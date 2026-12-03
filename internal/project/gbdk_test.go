package project

import (
	"errors"
	"path/filepath"
	"testing"
)

func TestGBDKResolvesSavedTerrainFootprintsAndOverrides(t *testing.T) {
	path := filepath.Join("..", "..", "tests", "fixtures", "reedwater-quay", "project.json")
	saved, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	scene := saved.Project.Scenes[0]
	scene.Actors[0].Point = Point{X: 1, Y: 17}
	scene.Actors[0].Footprint = &ActorFootprint{Point: Point{X: -3, Y: -2}, Width: 11, Height: 3}
	tiles, collision := gbdkBlockout(scene)
	for _, tc := range []struct {
		x, y      int
		tile, hit byte
	}{
		{0, 0, 3, 0},  // Top-down water is passable by default.
		{5, 5, 1, 1},  // Solid terrain.
		{25, 9, 2, 0}, // Force open cuts a gap in the wall.
		{25, 8, 1, 1}, // The adjacent wall remains.
		{5, 22, 1, 1}, // Force blocked on otherwise passable water.
		{0, 1, 1, 1},  // Footprint clamps at the scene edge.
		{1, 1, 1, 1},  // A one-pixel overlap blocks the neighboring cell.
		{1, 2, 1, 1},  // The footprint straddles both axes.
		{2, 2, 3, 0},  // A decorative actor does not block.
	} {
		index := tc.y*scene.Width + tc.x
		if tiles[index] != tc.tile || collision[index] != tc.hit {
			t.Errorf("cell (%d, %d): got tile %d and collision %d, want %d and %d",
				tc.x, tc.y, tiles[index], collision[index], tc.tile, tc.hit)
		}
	}
	scene.Blockout.CollisionOverrides = append(scene.Blockout.CollisionOverrides,
		BlockoutRegion{Kind: "blocked", TileArea: scene.Blockout.Elements[0].TileArea},
	)
	if _, err := exportGBDKScene(saved.Revision, scene); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("blocked spawn: %v", err)
	}
	scene.Width = gbdkMapLimit + 1
	if _, err := exportGBDKScene(saved.Revision, scene); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("oversize map: %v", err)
	}
}
