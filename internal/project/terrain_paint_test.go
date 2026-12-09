package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"os"
	"path/filepath"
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
			manifest, err := json.Marshal(tiledRecord{
				"type": "tileset", "tilewidth": 8, "tileheight": 8, "image": "sheet.png",
				"columns": len(rules), "tilecount": len(rules),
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
			if !set.Variants[len(rules)-1].Excluded {
				t.Fatal("explicit zero terrain probability should exclude the variant")
			}
			preview, err := PreviewTerrain(saved, "room", saved.Revision, "ground", TerrainStroke{set.ID, 1, tc.stroke}, nil)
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
				if tile.Point != tc.stroke[i] || tile.Tile != pack.Assets[id].ID {
					t.Fatalf("painted tile %d = %+v", i, tile)
				}
			}
			erase, err := PreviewTerrain(saved, "room", saved.Revision, "ground", TerrainStroke{set.ID, 0, []Point{tc.erase}}, &preview.Layer)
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
				return edit(ArtworkEdit{Op: "paint-terrain", LayerID: "ground", Terrain: &TerrainStroke{set.ID, color, cells}})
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
	path := filepath.Join(t.TempDir(), "project.json")
	room := `{"version":1,"id":"demo","name":"Demo","scenes":[{"id":"room","name":"Room","world":{"x":0,"y":0},"width":9,"height":8,"art":"","actors":[],"tileLayers":[{"id":"ground","name":"Ground","tiles":[]}]}]}`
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
