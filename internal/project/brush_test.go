package project

import (
	"errors"
	"reflect"
	"testing"
)

func TestArtworkBrushStroke(t *testing.T) {
	scene := Scene{Width: 7, Height: 5, TileLayers: []TileLayer{{ID: "ground", Tiles: []PaintedTile{}}}}
	edit := ArtworkEdit{Op: "paint", LayerID: "ground", Tile: "floor", BrushSize: new(3),
		Positions: []Point{{0, 0}, {1, 0}, {1, 0}, {2, 0}}}
	layers, err := editTileLayers("", Project{}, scene, edit)
	if err != nil {
		t.Fatal(err)
	}
	want := []PaintedTile{{"floor", TileArea{Point{0, 0}, 4, 1}}, {"floor", TileArea{Point{0, 1}, 4, 1}}}
	if !reflect.DeepEqual(layers[0].Tiles, want) {
		t.Fatalf("clipped overlapping stroke = %+v, want %+v", layers[0].Tiles, want)
	}
	scene.TileLayers = layers
	repeated, err := editTileLayers("", Project{}, scene, edit)
	if err != nil || !reflect.DeepEqual(repeated, layers) {
		t.Fatalf("repeated paint changed the layer: %+v, %v", repeated, err)
	}

	edit.Op, edit.BrushSize, edit.Positions = "erase", new(5), []Point{{0, 0}}
	erased, err := editTileLayers("", Project{}, scene, edit)
	want = []PaintedTile{{"floor", TileArea{Point{3, 0}, 1, 1}}, {"floor", TileArea{Point{3, 1}, 1, 1}}}
	if err != nil || !reflect.DeepEqual(erased[0].Tiles, want) {
		t.Fatalf("clipped eraser = %+v, %v", erased, err)
	}
	for _, invalid := range []ArtworkEdit{
		{Op: "erase", LayerID: "ground", BrushSize: new(0), Positions: []Point{{0, 0}}},
		{Op: "erase", LayerID: "ground", BrushSize: new(2), Positions: []Point{{0, 0}}},
		{Op: "erase", LayerID: "ground", BrushSize: new(3), Positions: []Point{{0, 0}, {-1, 1}}},
		{Op: "erase", LayerID: "ground", BrushSize: new(3), Positions: []Point{{0, 0}}, Area: &want[0].TileArea},
	} {
		if _, err := editTileLayers("", Project{}, scene, invalid); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("accepted invalid stroke %+v: %v", invalid, err)
		}
		if !reflect.DeepEqual(scene.TileLayers, layers) {
			t.Fatal("invalid stroke mutated the scene")
		}
	}
}

func TestTerrainBrushStroke(t *testing.T) {
	saved := terrainTestProjectSize(t, "trails.tsj", terrainFixture(t, "trails.tsj"), terrainFixture(t, "trails.png"), 9, 7)
	set := saved.Project.ArtworkImports[0].TerrainSets[0]
	stroke := TerrainStroke{SetID: set.ID, Color: 1, BrushSize: new(3), Cells: []Point{{1, 1}, {3, 1}, {0, 0}}}
	preview, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, nil)
	if err != nil {
		t.Fatal(err)
	}
	expanded := stroke
	expanded.BrushSize = nil
	expanded.Cells = []Point{{0, 0}, {2, 0}, {4, 0}, {0, 2}, {2, 2}, {4, 2}}
	explicit, err := PreviewTerrain(saved, "room", saved.Revision, "ground", expanded, nil)
	if err != nil || !reflect.DeepEqual(preview, explicit) || len(preview.Layer.TerrainPlacements) != 6 {
		t.Fatalf("wide terrain brush differs from explicit stamp union: %+v, %v", preview, err)
	}
	for _, color := range []int{0, 1} {
		rejected := stroke
		rejected.Color = color
		rejected.Cells = []Point{{0, 0}, {8, 0}}
		if _, err = PreviewTerrain(saved, "room", saved.Revision, "ground", rejected, &preview.Layer); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("accepted a center on a partial terrain stamp: %v", err)
		}
	}
	stroke.Color = 0
	erased, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, &preview.Layer)
	if err != nil || !erased.Changed || len(erased.Layer.Tiles) != 0 || len(erased.Layer.TerrainPlacements) != 0 {
		t.Fatalf("wide terrain eraser left artwork: %+v, %v", erased, err)
	}
	for _, invalid := range []TerrainStroke{
		{SetID: set.ID, Color: 1, BrushSize: new(7), Cells: []Point{{0, 0}}},
		{SetID: set.ID, Color: 1, BrushSize: new(3), Area: &TileArea{Point{}, 1, 1}},
	} {
		if _, err := PreviewTerrain(saved, "room", saved.Revision, "ground", invalid, nil); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("accepted invalid terrain stroke %+v: %v", invalid, err)
		}
	}
}

func BenchmarkWideBrushStroke(b *testing.B) {
	const side = 512
	b.Run("Artwork", func(b *testing.B) {
		scene := Scene{Width: side, Height: side, TileLayers: []TileLayer{{ID: "ground", Tiles: []PaintedTile{}}}}
		edit := ArtworkEdit{Op: "paint", LayerID: "ground", Tile: "floor", BrushSize: new(5)}
		for x := range side {
			edit.Positions = append(edit.Positions, Point{x, side / 2})
		}
		b.ReportAllocs()
		b.ResetTimer()
		for range b.N {
			if _, err := editTileLayers("", Project{}, scene, edit); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("Terrain", func(b *testing.B) {
		saved := terrainTestProjectSize(b, "trails.tsj", terrainFixture(b, "trails.tsj"), terrainFixture(b, "trails.png"), side, side)
		stroke := TerrainStroke{SetID: saved.Project.ArtworkImports[0].TerrainSets[0].ID, Color: 1, BrushSize: new(5)}
		for x := 0; x < side; x += 2 {
			stroke.Cells = append(stroke.Cells, Point{x, side / 2})
		}
		b.ReportAllocs()
		b.ResetTimer()
		for range b.N {
			if _, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, nil); err != nil {
				b.Fatal(err)
			}
		}
	})
}
