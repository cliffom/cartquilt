package project

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func denseArtworkSaveFixture(t testing.TB, bulk bool) (string, string, []TileLayer) {
	t.Helper()
	scenes := make([]Scene, 0, 4)
	for i, size := range []Point{{128, 128}, {192, 96}, {96, 192}, {20, 18}} {
		scene := Scene{ID: fmt.Sprintf("room-%d", i), Name: fmt.Sprintf("Room %d", i), Width: size.X, Height: size.Y,
			World: Point{X: 1800 * i}, Actors: []Actor{}, Blockout: &Blockout{Profile: DefaultMovementProfile}}
		if i < 3 {
			for cell := range 1155 {
				scene.Blockout.Terrain = append(scene.Blockout.Terrain, BlockoutRegion{Kind: "blocked",
					TileArea: TileArea{Point: Point{X: cell * 3 % size.X, Y: cell * 3 / size.X}, Width: 1, Height: 1}})
			}
		}
		scenes = append(scenes, scene)
	}
	var layers []TileLayer
	for i, count := range []int{16384, 8192, 4096} {
		name := []string{"ground", "detail", "overlay"}[i]
		layer := TileLayer{ID: name, Name: name, Tiles: make([]PaintedTile, count)}
		for j := range layer.Tiles {
			layer.Tiles[j] = PaintedTile{Tile: []string{"floor", "wall"}[(j+j/128)%2],
				TileArea: TileArea{Point: Point{X: j * (1 << i) % 128, Y: j * (1 << i) / 128}, Width: 1, Height: 1}}
		}
		layers = append(layers, layer)
	}
	if !bulk {
		scenes[0].TileLayers = layers
	}
	data, err := json.MarshalIndent(Project{Version: 1, ID: "artwork-save", Name: "Artwork save", Scenes: scenes}, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "project.json")
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	return path, fmt.Sprintf("%x", sha256.Sum256(data)), layers
}

func BenchmarkDenseArtworkSave(b *testing.B) {
	b.Run("SingleCell", func(b *testing.B) {
		path, revision, layers := denseArtworkSaveFixture(b, false)
		b.ReportAllocs()
		nextTile := "rug"
		for b.Loop() {
			layers[0].Tiles[0].Tile = nextTile
			result, err := RestoreArtwork(path, "room-0", RestoreArtworkInput{BaseRevision: revision, Layers: layers, AdvanceRevision: true})
			if err != nil {
				b.Fatal(err)
			}
			revision = result.Revision
			if nextTile == "rug" {
				nextTile = "floor"
			} else {
				nextTile = "rug"
			}
		}
	})
	b.Run("ShiftedImported", func(b *testing.B) {
		path, _, layers := denseArtworkSaveFixture(b, false)
		saved, err := Load(path)
		if err != nil {
			b.Fatal(err)
		}
		png, err := os.ReadFile("../../web/static/starter/floor.png")
		if err != nil {
			b.Fatal(err)
		}
		digest := artworkDigest(png)
		if err := writeArtworkBlobs(path, map[string][]byte{digest: png}); err != nil {
			b.Fatal(err)
		}
		const assetCount = 4096
		pack := ArtworkImport{ID: "import-fixture", Name: "Imported tiles", Source: digest}
		for i := range assetCount {
			id := fmt.Sprintf("tile:asset-%032x", i)
			pack.Assets = append(pack.Assets, ImportedArtwork{
				ArtworkAsset: ArtworkAsset{ID: id, Kind: "tile", Name: id, Width: 8, Height: 8},
				Image:        digest,
			})
		}
		ground := layers[0].Tiles
		for i := range ground {
			ground[i].Tile = pack.Assets[i%assetCount].ID
		}
		saved.Project.ArtworkImports = []ArtworkImport{pack}
		saved.Project.Scenes[0].TileLayers = layers
		manifest, err := json.MarshalIndent(saved.Project, "", "  ")
		if err != nil {
			b.Fatal(err)
		}
		if err := os.WriteFile(path, manifest, 0600); err != nil {
			b.Fatal(err)
		}
		// The brush leaves the surviving records in order and appends the repaint.
		repainted := ground[0]
		repainted.Tile = "rug"
		layers[0].Tiles = append(slices.Clone(ground[1:]), repainted)
		input := RestoreArtworkInput{
			BaseRevision: fmt.Sprintf("%x", sha256.Sum256(manifest)), Layers: layers, AdvanceRevision: true,
		}
		b.ReportAllocs()
		for b.Loop() {
			if _, err := RestoreArtwork(path, "room-0", input); err != nil {
				b.Fatal(err)
			}
			b.StopTimer()
			if err := os.WriteFile(path, manifest, 0600); err != nil {
				b.Fatal(err)
			}
			b.StartTimer()
		}
	})

	b.Run("Bulk", func(b *testing.B) {
		path, revision, layers := denseArtworkSaveFixture(b, true)
		emptyManifest, err := os.ReadFile(path)
		if err != nil {
			b.Fatal(err)
		}
		b.ReportAllocs()
		for b.Loop() {
			_, err := RestoreArtwork(path, "room-0", RestoreArtworkInput{BaseRevision: revision, Layers: layers})
			if err != nil {
				b.Fatal(err)
			}
			b.StopTimer()
			if err := os.WriteFile(path, emptyManifest, 0600); err != nil {
				b.Fatal(err)
			}
			b.StartTimer()
		}
	})
}
