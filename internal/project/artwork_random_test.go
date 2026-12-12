package project

import (
	"reflect"
	"slices"
	"testing"
)

func TestRandomArtworkWeightsAndOrder(t *testing.T) {
	scene := Scene{Width: 32, Height: 32, TileLayers: []TileLayer{{ID: "ground", Tiles: []PaintedTile{}}}}
	positions := make([]Point, 0, scene.Width*scene.Height)
	for y := range scene.Height {
		for x := range scene.Width {
			positions = append(positions, Point{x, y})
		}
	}
	zero, three := 0, 3
	edit := ArtworkEdit{Op: "paint-random", LayerID: "ground", Positions: positions,
		Random: &RandomArtworkBrush{Choices: []RandomArtworkChoice{
			{Tile: "floor"}, {Tile: "rug", Weight: &three}, {Tile: "wall", Weight: &zero},
		}},
	}
	paint := func() (map[Point]string, map[string]int) {
		t.Helper()
		layers, err := editTileLayers("", Project{}, scene, edit)
		if err != nil {
			t.Fatal(err)
		}
		cells := make(map[Point]string)
		counts := make(map[string]int)
		for _, tile := range layers[0].Tiles {
			cells[tile.Point] = tile.Tile
			counts[tile.Tile]++
		}
		return cells, counts
	}
	first, counts := paint()
	if len(first) != len(positions) || counts["wall"] != 0 || counts["rug"] < 720 || counts["rug"] > 820 {
		t.Fatalf("unexpected 1:3:0 distribution in 1024 cells: %v", counts)
	}
	slices.Reverse(positions)
	second, _ := paint()
	if !reflect.DeepEqual(first, second) {
		t.Fatal("changing stroke order changed the selected artwork")
	}
	for _, choices := range [][]RandomArtworkChoice{
		{{Tile: "floor", Weight: &zero}, {Tile: "rug", Weight: &zero}},
		{{Tile: "floor"}, {Tile: "floor"}},
		{{Tile: "floor"}, {Tile: "missing"}},
	} {
		edit.Random.Choices = choices
		if _, err := editTileLayers("", Project{}, scene, edit); err == nil {
			t.Fatalf("invalid choices accepted: %+v", choices)
		}
	}
}
