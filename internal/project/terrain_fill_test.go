package project

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func TestTerrainFillStampBoundaries(t *testing.T) {
	saved := terrainTestProject(t, "roads.tsj", terrainFixture(t, "roads.tsj"), terrainFixture(t, "roads.png"))
	pack := saved.Project.ArtworkImports[0]
	setID := pack.TerrainSets[0].ID
	layer := saved.Project.Scenes[0].TileLayers[0]
	// The one painted cell blocks its entire aligned 16×16 footprint.
	wall := PaintedTile{"wall", TileArea{Point{3, 3}, 1, 1}}
	layer.Tiles = append(layer.Tiles, wall)
	preview := func(stroke TerrainStroke, layer TileLayer) TerrainPreview {
		t.Helper()
		stroke.SetID = setID
		got, err := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, &layer)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	row := TileArea{Point{0, 2}, 9, 2}
	points := func(result TerrainPreview) []Point {
		var origins []Point
		for _, p := range result.Layer.TerrainPlacements {
			origins = append(origins, p.Point)
		}
		slices.SortFunc(origins, pointOrder)
		if !slices.Contains(result.Layer.Tiles, wall) {
			t.Fatal("fill changed unrelated artwork")
		}
		return origins
	}
	contiguous := preview(TerrainStroke{Color: 1, Fill: &TerrainFill{Seed: &Point{1, 3}, Bounds: &row}}, layer)
	if got := points(contiguous); !slices.Equal(got, []Point{{0, 2}}) {
		t.Fatalf("contiguous fill crossed the partial stamp: %v", got)
	}
	selection := preview(TerrainStroke{Color: 1, Selection: &row}, contiguous.Layer)
	if got := points(selection); !slices.Equal(got, []Point{{0, 2}, {4, 2}, {6, 2}}) {
		t.Fatalf("selection missed eligible cells or painted an incomplete stamp: %v", got)
	}
	unrelatedSeed := preview(TerrainStroke{Color: 1, Fill: &TerrainFill{Seed: &Point{2, 2}, Bounds: &row}}, selection.Layer)
	if unrelatedSeed.Changed {
		t.Fatal("unrelated artwork seeded the fill")
	}
	// Erase one stamp and retile its immediate recognized neighbor. The
	// disconnected road beyond the wall keeps its original placement.
	eraseBounds := TileArea{Point{4, 2}, 2, 2}
	erased := preview(TerrainStroke{Fill: &TerrainFill{Seed: &Point{5, 3}, Bounds: &eraseBounds}}, selection.Layer)
	if got := points(erased); !slices.Equal(got, []Point{{0, 2}, {6, 2}}) {
		t.Fatalf("unexpected erase targets: %v", got)
	}
	if !reflect.DeepEqual(erased.Layer.TerrainPlacements[0], selection.Layer.TerrainPlacements[0]) ||
		reflect.DeepEqual(erased.Layer.TerrainPlacements[1].Cells, selection.Layer.TerrainPlacements[2].Cells) {
		t.Fatal("erase failed to preserve the distant stamp or retile the perimeter")
	}

	misaligned := TileArea{Point{1, 2}, 4, 2}
	if preview(TerrainStroke{Selection: &misaligned}, erased.Layer).Changed {
		t.Fatal("selection erased a stamp that crossed its boundary")
	}
}

func TestTerrainFillAtomicFailure(t *testing.T) {
	saved := terrainTestProject(t, "roads.tsj", terrainFixture(t, "roads.tsj"), terrainFixture(t, "roads.png"))
	setID := saved.Project.ArtworkImports[0].TerrainSets[0].ID
	bounds := TileArea{Point{2, 2}, 4, 4}
	for _, tc := range []struct {
		stroke  TerrainStroke
		message string
	}{
		{TerrainStroke{Fill: &TerrainFill{Seed: &Point{2, 2}, Bounds: &bounds}}, ""},
		{TerrainStroke{Color: 1, Fill: &TerrainFill{Seed: &Point{2, 2}, Bounds: &bounds}}, "No matching tile"},
		{TerrainStroke{Color: 1, Selection: &bounds}, "No matching tile"},
		{TerrainStroke{Fill: &TerrainFill{}}, "choose a terrain fill seed"},
		{TerrainStroke{Fill: &TerrainFill{Seed: &Point{-1, 0}}}, "seed is outside"},
		{TerrainStroke{Selection: &TileArea{Point{8, 0}, 2, 2}}, "bounds are outside"},
		{TerrainStroke{Selection: &bounds, Fill: &TerrainFill{Seed: &Point{}}}, "supply exactly one terrain target"},
	} {
		stroke := tc.stroke
		stroke.SetID = setID
		preview, previewErr := PreviewTerrain(saved, "room", saved.Revision, "ground", stroke, nil)
		_, saveErr := ApplySceneAction(saved.Path, "room", SceneActionInput{
			BaseRevision: saved.Revision, Action: "artwork",
			Artwork: &ArtworkEdit{Op: "paint-terrain", LayerID: "ground", Terrain: &stroke},
		})
		if tc.message == "" {
			if previewErr != nil || saveErr != nil || preview.Changed {
				t.Fatalf("expected empty erase to be a no-op: %+v, %v, %v", preview, previewErr, saveErr)
			}
		} else {
			for _, err := range []error{previewErr, saveErr} {
				if !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), tc.message) {
					t.Fatalf("expected %q, got %v", tc.message, err)
				}
			}
		}
		current, err := OpenPath(saved.Path)
		if err != nil || current.Revision != saved.Revision {
			t.Fatalf("fill changed the saved layer: %v", err)
		}
	}
}

func TestTerrainFillStopsSearchingAfterCancellation(t *testing.T) {
	scene := Scene{Width: 512, Height: 512}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	scanned := 0
	positions, err := (TerrainStroke{Color: 1, Fill: &TerrainFill{Seed: &Point{}}}).fillPositions(
		ctx, scene, 1, terrainLayerIndex{}, func(Point) *terrainVariant {
			scanned++
			if scanned == 20 {
				cancel()
			}
			return nil
		})
	if !errors.Is(err, context.Canceled) || len(positions) != 0 || scanned > 512 {
		t.Fatalf("canceled fill returned %d targets after scanning %d cells: %v", len(positions), scanned, err)
	}
}
