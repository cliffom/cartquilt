package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func TestTerrainCornerAndMixedRules(t *testing.T) {
	cases := []struct {
		kind   string
		masks  [][8]int
		stroke []Point
		erase  Point
		want   []int
	}{
		{
			kind: "corner",
			masks: [][8]int{
				{0, 1, 0, 1, 0, 1, 0, 1},
				{0, 1, 0, 1, 0, 0, 0, 0},
			},
			stroke: []Point{{2, 2}, {3, 2}},
			erase:  Point{2, 2},
			want:   []int{1},
		},
		{
			kind: "mixed",
			masks: [][8]int{
				{0, 0, 1, 1, 1, 0, 0, 0},
				{0, 0, 0, 0, 1, 1, 1, 0},
				{1, 1, 1, 0, 0, 0, 0, 0},
				{1, 0, 0, 0, 0, 0, 1, 1},
				{0, 0, 0, 0, 1, 0, 0, 0},
				{0, 0, 1, 0, 0, 0, 0, 0},
				{1, 0, 0, 0, 0, 0, 1, 0},
			},
			stroke: []Point{{2, 2}, {3, 2}, {2, 3}, {3, 3}},
			erase:  Point{2, 2},
			want:   []int{4, 5, 6},
		},
	}
	for _, tc := range cases {
		t.Run(tc.kind, func(t *testing.T) {
			rules := make([]tiledRecord, 0, len(tc.masks)+1)
			for i, mask := range tc.masks {
				rules = append(rules, tiledRecord{"tileid": i, "wangid": mask})
			}
			rules = append(rules, tiledRecord{"tileid": len(tc.masks), "wangid": [8]int{0, 2}})
			weightedID := len(rules)
			rules = append(rules, tiledRecord{"tileid": weightedID, "wangid": tc.masks[0]})
			manifest, err := json.Marshal(tiledRecord{
				"type": "tileset", "tilewidth": 8, "tileheight": 8, "image": "sheet.png",
				"columns": len(rules), "tilecount": len(rules),
				"tiles": []tiledRecord{{"id": weightedID, "probability": 3}},
				"wangsets": []tiledRecord{{
					"name": "Surfaces", "type": tc.kind, "wangtiles": rules,
					"colors": []tiledRecord{{"name": "Grass"}, {"name": "Forbidden", "probability": 0}},
				}},
			})
			if err != nil {
				t.Fatal(err)
			}
			var pngData bytes.Buffer
			if err := png.Encode(&pngData, image.NewNRGBA(image.Rect(0, 0, 8*len(rules), 8))); err != nil {
				t.Fatal(err)
			}
			saved := terrainTestProject(t, "sheet.tsj", manifest, pngData.Bytes())
			pack := saved.Project.ArtworkImports[0]
			set := pack.TerrainSets[0]
			if !set.Variants[len(tc.masks)].Excluded {
				t.Fatal("explicit zero terrain probability should exclude the variant")
			}
			last := tc.stroke[len(tc.stroke)-1]
			area := TileArea{tc.stroke[0], last.X - tc.stroke[0].X + 1, last.Y - tc.stroke[0].Y + 1}
			preview, err := PreviewTerrain(saved, "room", saved.Revision, "ground", TerrainStroke{SetID: set.ID, Color: 1, Area: &area}, nil)
			if err != nil {
				t.Fatal(err)
			}
			if len(preview.Layer.Tiles) != len(tc.stroke) || !preview.Changed {
				t.Fatalf("unexpected painted layer: %+v", preview)
			}
			for i, tile := range preview.Layer.Tiles {
				id := i
				if tc.kind == "corner" {
					id = 0
				}
				if i == 0 {
					id = weightedID // The draw at (2, 2) falls in the heavier exact match.
				}
				if tile.Point != tc.stroke[i] || tile.Tile != pack.Assets[id].ID {
					t.Fatalf("painted tile %d = %+v", i, tile)
				}
			}
			fills := []TerrainStroke{
				{SetID: set.ID, Color: 1, Fill: &TerrainFill{Seed: &tc.stroke[0], Bounds: &area}},
				{SetID: set.ID, Color: 1, Selection: &area},
			}
			for _, fill := range fills {
				got, err := PreviewTerrain(saved, "room", saved.Revision, "ground", fill, nil)
				if err != nil || !reflect.DeepEqual(got, preview) {
					t.Fatalf("fill differs from rectangle: %+v, %v", got, err)
				}
			}
			eraseBounds := TileArea{tc.erase, 1, 1}
			erase, err := PreviewTerrain(saved, "room", saved.Revision, "ground", TerrainStroke{
				SetID: set.ID, Fill: &TerrainFill{Seed: &tc.erase, Bounds: &eraseBounds},
			}, &preview.Layer)
			if err != nil {
				t.Fatal(err)
			}
			if err != nil {
				t.Fatal(err)
			}
			if len(erase.Layer.Tiles) != len(tc.want) {
				t.Fatalf("unexpected erased layer: %+v", erase)
			}
			for i, tile := range erase.Layer.Tiles {
				if tile.Tile != pack.Assets[tc.want[i]].ID {
					t.Fatalf("wrong variant after erasing: %+v", tile)
				}
			}
		})
	}
}

func TestTerrainRectangleAtomicFailure(t *testing.T) {
	saved := terrainTestProject(t, "roads.tsj", terrainFixture(t, "roads.tsj"), terrainFixture(t, "roads.png"))
	set := saved.Project.ArtworkImports[0].TerrainSets[0]
	for _, tc := range []struct {
		name, message string
		area          TileArea
		cells         []Point
	}{
		{"conflicting inputs", "supply exactly one terrain target", TileArea{Point{}, 2, 1}, []Point{{}}},
		{"outside scene", "rectangle is outside", TileArea{Point{5, 1}, 5, 1}, nil},
		{"incomplete stamp", "full terrain tile needs room", TileArea{Point{5, 1}, 4, 1}, nil},
		{"missing match", "No matching tile", TileArea{Point{1, 1}, 4, 2}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			stroke := TerrainStroke{SetID: set.ID, Color: 1, Area: &tc.area, Cells: tc.cells}
			_, previewErr := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, nil)
			edit := ArtworkEdit{Op: "paint-terrain", LayerID: "ground", Terrain: &stroke}
			_, saveErr := ApplySceneAction(saved.Path, "room", SceneActionInput{
				BaseRevision: saved.Revision, Action: "artwork", Artwork: &edit,
			})
			for _, err := range []error{previewErr, saveErr} {
				if !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), tc.message) {
					t.Fatalf("expected %q, got %v", tc.message, err)
				}
			}
			current, err := OpenPath(saved.Path)
			if err != nil || current.Revision != saved.Revision {
				t.Fatalf("failed rectangle changed the scene: %v", err)
			}
		})
	}
}

func TestTerrainStampRecognitionAndAtomicFailure(t *testing.T) {
	for _, ext := range []string{"tsj", "tsx"} {
		t.Run(ext, func(t *testing.T) {
			read := func(name string) []byte {
				data, err := os.ReadFile(filepath.Join("..", "..", "tests", "fixtures", "tiled-terrain", name))
				if err != nil {
					t.Fatal(err)
				}
				return data
			}
			saved := terrainTestProject(t, "roads."+ext, read("roads."+ext), read("roads.png"))
			pack := saved.Project.ArtworkImports[0]
			set := pack.TerrainSets[0]
			edit := func(operation ArtworkEdit) error {
				next, err := ApplySceneAction(saved.Path, "room", SceneActionInput{BaseRevision: saved.Revision, Action: "artwork", Artwork: &operation})
				if err == nil {
					saved.Snapshot = next.Snapshot
				}
				return err
			}
			paint := func(color int, cells ...Point) error {
				return edit(ArtworkEdit{Op: "paint-terrain", LayerID: "ground", Terrain: &TerrainStroke{SetID: set.ID, Color: color, Cells: cells}})
			}
			// A manually selected zero-probability variant is still recognized.
			manual := Point{2, 2}
			if err := edit(ArtworkEdit{Op: "paint-stamp", Tile: pack.Assets[0].ID, Position: &manual, LayerID: "ground"}); err != nil {
				t.Fatal(err)
			}
			if err := paint(1, Point{5, 3}); err != nil {
				t.Fatal(err)
			}
			layer := saved.Project.Scenes[0].TileLayers[0]
			if len(layer.TerrainPlacements) != 2 || layer.TerrainPlacements[1].Point != (Point{4, 2}) ||
				layer.TerrainPlacements[0].Cells[0] != pack.Assets[0].ID ||
				layer.TerrainPlacements[1].Cells[0] != pack.Assets[4].ID {
				t.Fatalf("unexpected stamp recognition: %+v", layer.TerrainPlacements)
			}
			// A manual cell edit invalidates the entire first stamp. Repainting
			// its original cell by hand cannot recreate its placement identity.
			area := TileArea{Point{3, 3}, 1, 1}
			for _, tile := range []string{"wall", pack.Assets[0].Tiled.Cells[3]} {
				if err := edit(ArtworkEdit{Op: "paint", Tile: tile, Area: &area, LayerID: "ground"}); err != nil {
					t.Fatal(err)
				}
			}
			var err error
			saved, err = OpenPath(saved.Path)
			if err != nil {
				t.Fatal(err)
			}
			layer = saved.Project.Scenes[0].TileLayers[0]
			if len(layer.TerrainPlacements) != 1 {
				t.Fatalf("stale identity survived: %+v", layer.TerrainPlacements)
			}
			if err := paint(1, Point{5, 3}); err != nil {
				t.Fatal(err)
			}
			scene := saved.Project.Scenes[0]
			cells := tileLayerCells(scene, scene.TileLayers[0])
			if !(TerrainPlacement{Point: manual, Cells: pack.Assets[0].Tiled.Cells}).matches(cells, scene.Width) {
				t.Fatal("terrain painting modified unrelated constituent cells")
			}
			before := saved
			for _, failure := range []struct {
				cells   []Point
				message string
			}{
				{[]Point{{0, 0}, {4, 4}}, "No matching tile in Connections at (4, 2)"},
				{[]Point{{0, 0}, {2, 2}}, "Other artwork occupies"},
				{[]Point{{0, 0}, {8, 2}}, "needs room"},
			} {
				if err := paint(1, failure.cells...); !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), failure.message) {
					t.Fatalf("expected rejected terrain stroke at %v: %v", failure.cells, err)
				}
				current, err := OpenPath(saved.Path)
				if err != nil || current.Revision != before.Revision {
					t.Fatalf("failed stroke changed the scene: %v", err)
				}
			}
		})
	}
}

func TestLegacyTiledWangSetsKeepManualTiles(t *testing.T) {
	sheet, err := os.ReadFile(filepath.Join("..", "..", "tests", "fixtures", "tiled-terrain", "roads.png"))
	if err != nil {
		t.Fatal(err)
	}
	fixtures := map[string]string{
		"roads.tsj": `{"type":"tileset","name":"Roads","tilewidth":16,"tileheight":16,"tilecount":7,"columns":7,"image":"roads.png",
			"wangsets":[{"name":"Legacy road","cornercolors":[],"edgecolors":[{"name":"Road","color":"#e3aa68","tile":0}],
				"wangtiles":[{"tileid":0,"wangid":[0,0,1,0,0,0,0,0]}]}]}`,
		"roads.tsx": `<tileset name="Roads" tilewidth="16" tileheight="16" tilecount="7" columns="7">
			<image source="roads.png"/>
			<wangsets><wangset name="Legacy road" tile="0">
				<wangedgecolor name="Road" color="#e3aa68" tile="0" probability="1"/>
				<wangtile tileid="0" wangid="0x00000100"/>
			</wangset></wangsets></tileset>`,
	}
	for name, manifest := range fixtures {
		t.Run(name, func(t *testing.T) {
			saved := terrainTestProject(t, name, []byte(manifest), sheet)
			pack := saved.Project.ArtworkImports[0]
			if len(pack.TerrainSets) != 0 || len(pack.Assets) != 28 || pack.Assets[0].Tiled == nil {
				t.Fatal("legacy metadata should leave the full manual tile palette available")
			}
			edit := ArtworkEdit{Op: "paint-stamp", Tile: pack.Assets[0].ID, LayerID: "ground", Position: &Point{1, 1}}
			result, err := ApplySceneAction(saved.Path, "room", SceneActionInput{BaseRevision: saved.Revision, Action: "artwork", Artwork: &edit})
			if err != nil || len(result.Project.Scenes[0].TileLayers[0].Tiles) != 4 {
				t.Fatalf("legacy sheet stamp was not painted: %v", err)
			}
		})
	}
}

func terrainTestProject(t *testing.T, name string, manifest, sheet []byte) Saved {
	t.Helper()
	return terrainTestProjectSize(t, name, manifest, sheet, 9, 8)
}

func terrainTestProjectSize(t testing.TB, name string, manifest, sheet []byte, width, height int) Saved {
	t.Helper()
	path := filepath.Join(t.TempDir(), "project.json")
	room := fmt.Sprintf(`{"version":1,"id":"demo","name":"Demo","scenes":[{"id":"room","name":"Room","world":{"x":0,"y":0},"width":%d,"height":%d,"art":"","actors":[],"tileLayers":[{"id":"ground","name":"Ground","tiles":[]}]}]}`, width, height)
	if err := os.WriteFile(path, []byte(room), 0600); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	imported, err := ImportArtwork(path, ImportArtworkInput{
		BaseRevision: before.Revision, Kind: "tiled", PNGName: strings.TrimSuffix(name, filepath.Ext(name)) + ".png",
		PNG: sheet, ManifestName: name, Manifest: manifest,
	})
	if err != nil {
		t.Fatal(err)
	}
	return Saved{Path: path, Snapshot: imported}
}

func terrainFixture(t testing.TB, name string) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "tests", "fixtures", "tiled-terrain", name))
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func meadowStroke(saved Saved) TerrainStroke {
	scene := saved.Project.Scenes[0]
	stroke := TerrainStroke{SetID: saved.Project.ArtworkImports[0].TerrainSets[0].ID, Color: 1}
	stroke.Cells = make([]Point, 0, scene.Width*scene.Height)
	for y := range scene.Height {
		for x := range scene.Width {
			stroke.Cells = append(stroke.Cells, Point{x, y})
		}
	}
	return stroke
}

func TestWeightedMeadow(t *testing.T) {
	const side = 96
	var tsjLayout []int
	for _, ext := range []string{"tsj", "tsx"} {
		t.Run(ext, func(t *testing.T) {
			name := "meadow." + ext
			saved := terrainTestProjectSize(t, name, terrainFixture(t, name), terrainFixture(t, "meadow.png"), side, side)
			saved, err := OpenPath(saved.Path)
			if err != nil {
				t.Fatal(err)
			}
			pack := saved.Project.ArtworkImports[0]
			set := pack.TerrainSets[0]
			if len(set.ColorProbabilities) != 3 || tiledProbability(set.ColorProbabilities[0]) != 2 ||
				tiledProbability(set.ColorProbabilities[1]) != 0 || set.ColorProbabilities[2] != nil {
				t.Fatalf("wrong saved terrain probabilities: %+v", set.ColorProbabilities)
			}
			weights := []float64{10, 6, 3, 1, 0, 0.25, 1}
			sourceIDs := make(map[string]int)
			for i, asset := range pack.Assets {
				sourceIDs[asset.ID] = asset.Tiled.ID
				if got := tiledProbability(asset.Tiled.Probability); got != weights[i] {
					t.Fatalf("tile %d probability = %g, want %g", i, got, weights[i])
				}
			}
			stroke := meadowStroke(saved)
			forbidden := TerrainStroke{SetID: set.ID, Color: 2, Cells: []Point{{0, 0}}}
			if _, err := PreviewTerrain(saved, "room", saved.Revision, "ground", forbidden, nil); !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("expected zero-probability terrain to reject automatic placement, got %v", err)
			}
			preview := func(stroke TerrainStroke, draft *TileLayer) TerrainPreview {
				t.Helper()
				result, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, draft)
				if err != nil {
					t.Fatal(err)
				}
				return result
			}
			first := preview(stroke, nil)
			slices.Reverse(stroke.Cells)
			if repeated := preview(stroke, nil); !reflect.DeepEqual(first, repeated) {
				t.Fatal("changing stroke order changed the preview")
			}
			layer := first.Layer
			if !first.Changed || len(layer.Tiles) != side*side {
				t.Fatalf("expected a full meadow, got %d cells", len(layer.Tiles))
			}
			layout := make([]int, len(layer.Tiles))
			counts := make([]int, 4)
			for i, tile := range layer.Tiles {
				id, ok := sourceIDs[tile.Tile]
				if !ok || id >= len(counts) {
					t.Fatalf("incompatible or excluded tile %q at %v", tile.Tile, tile.Point)
				}
				layout[i] = id
				counts[id]++
			}
			for id, count := range counts {
				got := float64(count) / float64(side*side)
				want := weights[id] / 20
				if got < want-0.015 || got > want+0.015 {
					t.Errorf("tile %d frequency = %.3f, want %.3f", id, got, want)
				}
			}
			if ext == "tsj" {
				tsjLayout = layout
			} else if !slices.Equal(tsjLayout, layout) {
				t.Fatal("equivalent TSJ and TSX imports produced different layouts")
			}

			// The positive and zero-weight manual variants are recognized and
			// retained on neighbors whose mask remains unchanged.
			for _, id := range []int{0, 4} {
				draft := TileLayer{ID: "ground", Name: "Ground", Tiles: []PaintedTile{
					{Tile: pack.Assets[id].ID, TileArea: TileArea{Point{0, 0}, 1, 1}},
				}}
				local := preview(TerrainStroke{SetID: set.ID, Color: 1, Cells: []Point{{1, 0}}}, &draft)
				if local.Layer.Tiles[0] != draft.Tiles[0] || len(local.Layer.Tiles) != 2 {
					t.Fatalf("neighbor tile %d changed: %+v", id, local.Layer.Tiles)
				}
			}
			if reapplied := preview(stroke, &layer); reapplied.Changed {
				t.Fatal("repainting the same mask changed the existing variants")
			}
			edit := ArtworkEdit{Op: "paint-terrain", LayerID: layer.ID, Terrain: &stroke}
			result, err := ApplySceneAction(saved.Path, "room", SceneActionInput{BaseRevision: saved.Revision, Action: "artwork", Artwork: &edit})
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(result.Project.Scenes[0].TileLayers[0], layer) {
				t.Fatal("apply differed from preview")
			}
			reopened, err := OpenPath(saved.Path)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(reopened.Project.Scenes[0].TileLayers[0], layer) {
				t.Fatal("reopened artwork differed from preview")
			}
			if _, err := PreviewTerrain(reopened, "room", saved.Revision, "ground", stroke, nil); !errors.Is(err, ErrStaleRevision) {
				t.Fatalf("expected stale revision, got %v", err)
			}
		})
	}
}

func TestTiledRejectsInvalidProbabilities(t *testing.T) {
	sheet := terrainFixture(t, "meadow.png")
	for _, tc := range []struct {
		file, from, to string
	}{
		{"meadow.tsj", `"probability": 10`, `"probability": -10`},
		{"meadow.tsj", `"probability": 2`, `"probability": -2`},
		{"meadow.tsx", `probability="10"`, `probability="NaN"`},
		{"meadow.tsx", `probability="2"`, `probability="Inf"`},
	} {
		t.Run(tc.file+tc.to, func(t *testing.T) {
			saved := terrainTestProject(t, tc.file, terrainFixture(t, tc.file), sheet)
			definition := strings.Replace(string(terrainFixture(t, tc.file)), tc.from, tc.to, 1)
			_, err := ImportArtwork(saved.Path, ImportArtworkInput{
				BaseRevision: saved.Revision, Kind: "tiled", PNGName: "meadow.png", PNG: sheet,
				ManifestName: tc.file, Manifest: []byte(definition),
			})
			if !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), "probability") {
				t.Fatalf("expected invalid probability, got %v", err)
			}
			reopened, err := OpenPath(saved.Path)
			if err != nil || reopened.Revision != saved.Revision {
				t.Fatalf("failed import changed the project: %v", err)
			}
		})
	}
}

func BenchmarkDenseWeightedTerrainStroke(b *testing.B) {
	name := "meadow.tsj"
	saved := terrainTestProjectSize(b, name, terrainFixture(b, name), terrainFixture(b, "meadow.png"), 128, 128)
	stroke := meadowStroke(saved)
	b.ResetTimer()
	for range b.N {
		if _, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, nil); err != nil {
			b.Fatal(err)
		}
	}
}
