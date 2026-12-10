package editor

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"cartquilt/internal/project"
)

type terrainPreviewFixture struct {
	saved project.Saved
	scene project.Scene
	layer project.TileLayer
	setID string
}

// Repeat the same 16×16 road stamp across the layer. Leave space around (0,0)
// for a no-op and around (4,0) for an isolated new placement.
func makeTerrainPreviewFixture(t testing.TB, side int) terrainPreviewFixture {
	t.Helper()
	path := filepath.Join(t.TempDir(), "project.json")
	layer := project.TileLayer{ID: "ground", Name: "Ground", Tiles: []project.PaintedTile{}}
	scene := project.Scene{ID: "room", Name: "Room", Width: side, Height: side, Actors: []project.Actor{}, TileLayers: []project.TileLayer{layer}}
	initial := project.Project{Version: 1, ID: "fixture", Name: "Fixture", Scenes: []project.Scene{scene}}
	write := func(world project.Project) {
		t.Helper()
		data, err := json.Marshal(world)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(initial)
	saved, err := project.OpenPath(path)
	if err != nil {
		t.Fatal(err)
	}
	read := func(name string) []byte {
		t.Helper()
		data, err := os.ReadFile(filepath.Join("..", "..", "tests", "fixtures", "tiled-terrain", name))
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	imported, err := project.ImportArtwork(path, project.ImportArtworkInput{
		BaseRevision: saved.Revision, Kind: "tiled", PNGName: "roads.png", PNG: read("roads.png"),
		ManifestName: "roads.tsj", Manifest: read("roads.tsj"),
	})
	if err != nil {
		t.Fatal(err)
	}
	pack := imported.Project.ArtworkImports[0]
	setID := pack.TerrainSets[0].ID
	var cells []string
	for _, asset := range pack.Assets {
		if asset.Tiled != nil && asset.Tiled.ID == 4 {
			cells = asset.Tiled.Cells // Road with no connected edges.
			break
		}
	}
	if len(cells) != 4 {
		t.Fatal("missing isolated road stamp")
	}
	gaps := map[project.Point]bool{{X: 2}: true, {X: 4}: true, {X: 6}: true, {Y: 2}: true, {X: 2, Y: 2}: true, {X: 4, Y: 2}: true}
	for y := 0; y < side; y += 2 {
		for x := 0; x < side; x += 2 {
			p := project.Point{X: x, Y: y}
			if gaps[p] {
				continue
			}
			layer.TerrainPlacements = append(layer.TerrainPlacements, project.TerrainPlacement{Point: p, SetID: setID, Cells: cells})
			for i, tile := range cells {
				layer.Tiles = append(layer.Tiles, project.PaintedTile{Tile: tile, TileArea: project.TileArea{
					Point: project.Point{X: x + i%2, Y: y + i/2}, Width: 1, Height: 1,
				}})
			}
		}
	}
	imported.Project.Scenes[0].TileLayers[0] = layer
	write(imported.Project)
	saved, err = project.OpenPath(path)
	if err != nil {
		t.Fatal(err)
	}
	scene = saved.Project.Scenes[0]
	return terrainPreviewFixture{saved: saved, scene: scene, layer: scene.TileLayers[0], setID: setID}
}

const terrainPreviewTestURL = "/api/project/scenes/room/terrain-preview"

func terrainPreviewRequest(handler http.Handler, body []byte) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "http://localhost"+terrainPreviewTestURL, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

type legacyTerrainRequest struct {
	BaseRevision string                `json:"baseRevision"`
	Layer        project.TileLayer     `json:"layer"`
	Stroke       project.TerrainStroke `json:"stroke"`
}

func benchmarkTerrainPreviews(b *testing.B, protocol func(terrainPreviewFixture) (http.Handler, func(project.TerrainStroke) ([]byte, error))) {
	for _, side := range []int{16, 512} {
		b.Run(fmt.Sprint(side), func(b *testing.B) {
			fixture := makeTerrainPreviewFixture(b, side)
			handler, encode := protocol(fixture)
			for _, tc := range []struct {
				name  string
				point project.Point
			}{
				{"noop", project.Point{}}, {"paint", project.Point{X: 4}},
			} {
				b.Run(tc.name, func(b *testing.B) {
					body, err := encode(project.TerrainStroke{SetID: fixture.setID, Color: 1, Cells: []project.Point{tc.point}})
					if err != nil {
						b.Fatal(err)
					}
					rec := terrainPreviewRequest(handler, body) // Warm the saved snapshot and working-layer index.
					if rec.Code != http.StatusOK {
						b.Fatalf("status %d: %s", rec.Code, rec.Body)
					}
					var status struct{ Changed bool }
					if err := json.Unmarshal(rec.Body.Bytes(), &status); err != nil || status.Changed != (tc.name != "noop") {
						b.Fatalf("unexpected preview: changed %v, error %v", status.Changed, err)
					}
					b.ReportAllocs()
					b.ResetTimer()
					for range b.N {
						if rec := terrainPreviewRequest(handler, body); rec.Code != http.StatusOK {
							b.Fatalf("status %d", rec.Code)
						}
					}
					b.StopTimer()
					b.ReportMetric(float64(len(body)), "request-B")
					b.ReportMetric(float64(rec.Body.Len()), "response-B")
				})
			}
		})
	}
}

// Run this on the pre-patch revision. The dense legacy request exceeds the
// production cap. Give only this benchmark enough room to measure the old
// decoder, matcher and encoder instead of timing the rejection.
func BenchmarkTerrainPreviewLegacy(b *testing.B) {
	benchmarkTerrainPreviews(b, func(fixture terrainPreviewFixture) (http.Handler, func(project.TerrainStroke) ([]byte, error)) {
		mux := http.NewServeMux()
		mux.HandleFunc("POST /api/project/scenes/{scene}/terrain-preview", func(w http.ResponseWriter, r *http.Request) {
			var input legacyTerrainRequest
			if !decodeLocalRequestWithLimit(w, r, &input, 64*1024*1024) {
				return
			}
			preview, err := project.PreviewTerrain(fixture.saved, r.PathValue("scene"), input.BaseRevision, input.Layer.ID, input.Stroke, &input.Layer)
			if err != nil {
				writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			json.NewEncoder(w).Encode(preview)
		})
		return mux, func(stroke project.TerrainStroke) ([]byte, error) {
			return json.Marshal(legacyTerrainRequest{fixture.saved.Revision, fixture.layer, stroke})
		}
	})
}
