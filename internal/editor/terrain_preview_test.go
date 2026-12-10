package editor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

func BenchmarkTerrainPreviewCompact(b *testing.B) {
	benchmarkTerrainPreviews(b, func(fixture terrainPreviewFixture) (http.Handler, func(project.TerrainStroke) ([]byte, error)) {
		handler := New(&fixture.saved, fstest.MapFS{})
		return handler, func(stroke project.TerrainStroke) ([]byte, error) {
			return json.Marshal(terrainPreviewInput{BaseRevision: fixture.saved.Revision, LayerID: fixture.layer.ID, Stroke: stroke})
		}
	})
}

func TestTerrainPreviewDenseRequest(t *testing.T) {
	fixture := makeTerrainPreviewFixture(t, 512)
	stroke := project.TerrainStroke{SetID: fixture.setID, Color: 1, Cells: []project.Point{{X: 4}}}
	old, err := json.Marshal(legacyTerrainRequest{fixture.saved.Revision, fixture.layer, stroke})
	if err != nil || len(old) <= maxSceneRestoreSize {
		t.Fatalf("expected legacy request over 32 MiB, got %d bytes: %v", len(old), err)
	}
	handler := New(&fixture.saved, fstest.MapFS{})
	draft, _ := json.Marshal(project.TerrainLayerDraft{
		Name: fixture.layer.Name,
		TerrainLayerPatch: project.TerrainLayerPatch{Tiles: []project.TerrainSplice[project.PaintedTile]{
			{At: len(fixture.layer.Tiles), Insert: []project.PaintedTile{{
				Tile: "wall", TileArea: project.TileArea{Point: project.Point{X: 6}, Width: 1, Height: 1},
			}}},
		}},
	})
	input := terrainPreviewInput{BaseRevision: fixture.saved.Revision, LayerID: fixture.layer.ID, Draft: draft, Stroke: stroke}
	encode := func() []byte {
		t.Helper()
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		if len(body) > 1024 {
			t.Fatalf("one-cell request has %d bytes", len(body))
		}
		return body
	}
	rec := terrainPreviewRequest(handler, encode())
	var preview project.TerrainPatchPreview
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &preview) != nil ||
		!preview.Changed || preview.Patch == nil || len(preview.Patch.Tiles) != 1 ||
		preview.Patch.Tiles[0].At != len(fixture.layer.Tiles)+1 || rec.Body.Len() > 1024 {
		t.Fatalf("unexpected dense preview: %d %s", rec.Code, rec.Body)
	}
	input.Stroke.Cells = []project.Point{{}}
	rec = terrainPreviewRequest(handler, encode())
	if rec.Code != http.StatusOK || rec.Body.String() != "{\"changed\":false}\n" {
		t.Fatalf("unexpected no-op preview: %d %s", rec.Code, rec.Body)
	}
	input.Stroke.Cells = []project.Point{{X: 6}}
	if rec := terrainPreviewRequest(handler, encode()); rec.Code != http.StatusBadRequest {
		t.Fatalf("draft obstacle was ignored: %d %s", rec.Code, rec.Body)
	}
	input.BaseRevision = "stale"
	if rec := terrainPreviewRequest(handler, encode()); rec.Code != http.StatusConflict ||
		rec.Header().Get("Cartquilt-Conflict") != "stale-revision" {
		t.Fatalf("cached layer accepted stale revision: %d %s", rec.Code, rec.Body)
	}

	// A solid 512×512 terrain fill can produce a stack larger than the
	// ordinary scene request limit. The Artwork save accepts the full draft.
	fill := project.TerrainStroke{SetID: fixture.setID, Color: 1, Selection: &project.TileArea{
		Point: project.Point{X: 4}, Width: 2, Height: 2,
	}}
	full, err := project.PreviewTerrain(fixture.saved, "room", fixture.saved.Revision, fixture.layer.ID, fill, nil)
	if err != nil || !full.Changed {
		t.Fatalf("expected a changed dense layer: %v", err)
	}
	artwork, err := json.Marshal(project.RestoreArtworkInput{
		BaseRevision: fixture.saved.Revision, Layers: []project.TileLayer{full.Layer}, AdvanceRevision: true,
	})
	if err != nil || len(artwork) <= maxSceneRestoreSize {
		t.Fatalf("expected a large Artwork save, got %d bytes: %v", len(artwork), err)
	}
	req := httptest.NewRequest("PUT", "http://localhost/api/project/scenes/room/artwork", bytes.NewReader(artwork))
	req.Header.Set("Content-Type", "application/json")
	saved := httptest.NewRecorder()
	handler.ServeHTTP(saved, req)
	if saved.Code != http.StatusOK {
		t.Fatalf("large Artwork save failed: status %d", saved.Code)
	}
	reopened, err := project.OpenPath(fixture.saved.Path)
	if err != nil || reopened.Revision == fixture.saved.Revision ||
		len(reopened.Project.Scenes[0].TileLayers[0].TerrainPlacements) != len(full.Layer.TerrainPlacements) {
		t.Fatalf("large Artwork save did not persist the fill: %v", err)
	}
}

func TestTerrainPreviewSnapshotResponse(t *testing.T) {
	fixture := makeTerrainPreviewFixture(t, 16)
	handler := New(&fixture.saved, fstest.MapFS{})
	request := func(stroke project.TerrainStroke, layerID, draft string) *json.RawMessage {
		t.Helper()
		stroke.SetID = fixture.setID
		body, err := json.Marshal(terrainPreviewInput{
			BaseRevision: fixture.saved.Revision, LayerID: layerID, Draft: json.RawMessage(draft),
			Stroke: stroke,
		})
		if err != nil {
			t.Fatal(err)
		}
		rec := terrainPreviewRequest(handler, body)
		if rec.Code != http.StatusOK {
			t.Fatalf("status %d: %s", rec.Code, rec.Body)
		}
		result := json.RawMessage(rec.Body.Bytes())
		return &result
	}
	type contractCase struct {
		Name     string             `json:"name"`
		Response *json.RawMessage   `json:"response"`
		Expected *project.TileLayer `json:"expected,omitempty"`
	}
	testCases := []contractCase{
		{Name: "noop", Response: request(project.TerrainStroke{Color: 1, Cells: []project.Point{{}}}, "ground", "")},
	}
	for _, test := range []struct {
		name   string
		stroke project.TerrainStroke
	}{
		{"paint", project.TerrainStroke{Color: 1, Cells: []project.Point{{X: 4}}}},
		{"erase", project.TerrainStroke{Cells: []project.Point{{}}}},
		{"rectangle", project.TerrainStroke{Color: 1, Area: &project.TileArea{Point: project.Point{X: 3, Y: 1}, Width: 2, Height: 1}}},
		{"fill", project.TerrainStroke{Color: 1, Fill: &project.TerrainFill{
			Seed: &project.Point{X: 4}, Bounds: &project.TileArea{Point: project.Point{X: 4}, Width: 2, Height: 2},
		}}},
		{"selection", project.TerrainStroke{Selection: &project.TileArea{Point: project.Point{}, Width: 4, Height: 2}}},
	} {
		stroke := test.stroke
		stroke.SetID = fixture.setID
		expected, err := project.PreviewTerrain(fixture.saved, fixture.scene.ID, fixture.saved.Revision, "ground", stroke, nil)
		if err != nil || !expected.Changed {
			t.Fatalf("saved preview %s: changed %v, error %v", test.name, expected.Changed, err)
		}
		response := request(stroke, "ground", "")
		var patch project.TerrainPatchPreview
		if err := json.Unmarshal(*response, &patch); err != nil || !patch.Changed || patch.Patch == nil {
			t.Fatalf("missing patch for %s: %s", test.name, *response)
		}
		testCases = append(testCases, contractCase{test.name, response, &expected.Layer})
	}
	newLayer := request(project.TerrainStroke{Color: 1, Cells: []project.Point{{}}}, "new-layer", `{"name":"Working draft"}`)
	var patch project.TerrainPatchPreview
	if json.Unmarshal(*newLayer, &patch) != nil || patch.Patch == nil ||
		len(patch.Patch.Placements) != 1 || len(patch.Patch.Placements[0].Insert) != 1 ||
		patch.Patch.Placements[0].Insert[0].Point != (project.Point{}) {
		t.Fatalf("unexpected preview for new draft layer: %s", *newLayer)
	}
	for _, draft := range []string{
		`null`, `{"name":"Ground","extra":true}`,
		`{"name":"Ground","tiles":[{"at":0,"delete":2},{"at":1,"delete":1}]}`,
		`{"name":"Ground","tiles":[{"at":0,"delete":1}]}`, // Breaks a retained placement.
		`{"name":"Ground","tiles":[{"at":0,"insert":[{"tile":"wall","x":0,"y":0,"width":1,"height":1}]}]}`,
	} {
		body, _ := json.Marshal(terrainPreviewInput{
			BaseRevision: fixture.saved.Revision, LayerID: "ground", Draft: json.RawMessage(draft),
			Stroke: project.TerrainStroke{SetID: fixture.setID, Color: 1, Cells: []project.Point{{}}},
		})
		if rec := terrainPreviewRequest(handler, body); rec.Code != http.StatusBadRequest {
			t.Fatalf("invalid draft %s: %d %s", draft, rec.Code, rec.Body)
		}
	}
	if output := os.Getenv("CARTQUILT_TERRAIN_CONTRACT_OUTPUT"); output != "" {
		body, err := json.Marshal(map[string]any{"snapshot": fixture.saved.Snapshot, "cases": testCases})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(output, body, 0600); err != nil {
			t.Fatal(err)
		}
	}
}

func BenchmarkLargeTerrainFill(b *testing.B) {
	fixture := makeTerrainPreviewFixture(b, 512)
	stroke := project.TerrainStroke{SetID: fixture.setID, Fill: &project.TerrainFill{Seed: &project.Point{X: 20, Y: 20}}}
	b.Run("editor-HTTP", func(b *testing.B) {
		handler := New(&fixture.saved, fstest.MapFS{})
		body, err := json.Marshal(terrainPreviewInput{BaseRevision: fixture.saved.Revision, LayerID: fixture.layer.ID, Stroke: stroke})
		if err != nil {
			b.Fatal(err)
		}
		first := terrainPreviewRequest(handler, body)
		if first.Code != http.StatusOK {
			b.Fatalf("status %d: %s", first.Code, first.Body)
		}
		b.ReportAllocs()
		for b.Loop() {
			if rec := terrainPreviewRequest(handler, body); rec.Code != http.StatusOK {
				b.Fatalf("status %d", rec.Code)
			}
		}
		b.ReportMetric(float64(len(body)), "request-B")
		b.ReportMetric(float64(first.Body.Len()), "response-B")
	})
	b.Run("headless-project-preview", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			preview, err := project.PreviewTerrain(fixture.saved, "room", fixture.saved.Revision, fixture.layer.ID, stroke, nil)
			if err != nil || !preview.Changed || len(preview.Layer.TerrainPlacements) != 1 {
				b.Fatalf("large fill did not leave exactly one isolated stamp: %v", err)
			}
		}
	})
	b.Run("live-MCP-proposal", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			preview, review, _, err := project.PrepareTerrainReview(fixture.saved, "room", fixture.saved.Revision, fixture.layer.ID, stroke)
			if err != nil || !preview.Changed || len(preview.Layer.TerrainPlacements) != 1 || review.Patch == nil {
				b.Fatalf("large fill did not prepare a desktop proposal: %v", err)
			}
		}
	})
}
