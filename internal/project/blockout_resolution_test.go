package project

import (
	"errors"
	"slices"
	"testing"
)

func TestThreeWayBlockout(t *testing.T) {
	// x=0 is saved-only, x=1 draft-only, x=2 identical, x=3 disputed.
	region := func(x, width int, kind string) BlockoutRegion {
		return BlockoutRegion{kind, TileArea{Point{x, 0}, width, 2}}
	}
	layer := func(regions ...BlockoutRegion) *Blockout {
		return &Blockout{Profile: DefaultMovementProfile, Terrain: regions}
	}
	scene := Scene{ID: "room", Width: 4, Height: 2, Blockout: layer(region(0, 1, "water"), region(1, 1, "walkable"), region(2, 2, "pit"))}
	saved := Snapshot{Revision: "latest", Project: Project{ID: "market", Scenes: []Scene{scene}}}
	input := BlockoutResolutionInput{ProjectID: "market", BaseRevision: "latest", Width: 4, Height: 2,
		Baseline: layer(region(0, 4, "walkable")), Draft: layer(region(0, 1, "walkable"), region(1, 2, "pit"), region(3, 1, "blocked"))}
	review, err := CompareBlockout(saved, "room", input)
	want := []DisputedCell{{Point{3, 0}, "walkable", "pit", "blocked"}, {Point{3, 1}, "walkable", "pit", "blocked"}}
	if err != nil || !slices.Equal(review.Conflicts, want) || review.Identical != 2 || review.SavedOnly != 2 || review.DraftOnly != 2 {
		t.Fatalf("comparison: %+v %v", review, err)
	}
	choice := BlockoutChoice{new(3), new(0), "draft"}
	other := BlockoutChoice{new(3), new(1), "draft"}
	for _, choices := range [][]BlockoutChoice{nil, {choice, choice}, {choice, other, {new(0), new(0), "saved"}}, {choice, {new(3), new(1), "mine"}}} {
		input.Choices = choices
		if _, _, err := compareBlockout(saved, "room", input, true); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("accepted invalid choices %+v: %v", choices, err)
		}
	}
	input.Choices = []BlockoutChoice{choice, other}
	_, result, err := compareBlockout(saved, "room", input, true)
	if err != nil || !slices.Equal(result.Terrain, []BlockoutRegion{region(0, 1, "water"), region(1, 2, "pit"), region(3, 1, "blocked")}) {
		t.Fatalf("resolution: %+v %v", result, err)
	}
}

func TestBlockoutResolutionRejectsAmbiguousInputs(t *testing.T) {
	point := Point{1, 1}
	tile := TileArea{point, 1, 1}
	for name, change := range map[string]func(*Scene, *BlockoutResolutionInput){
		"project":          func(_ *Scene, in *BlockoutResolutionInput) { in.ProjectID = "other" },
		"resize":           func(s *Scene, _ *BlockoutResolutionInput) { s.Width++ },
		"missing baseline": func(_ *Scene, in *BlockoutResolutionInput) { in.Baseline = nil },
		"missing draft":    func(_ *Scene, in *BlockoutResolutionInput) { in.Draft = nil },
		"layer order": func(s *Scene, in *BlockoutResolutionInput) {
			s.TileLayers = []TileLayer{{ID: "one"}, {ID: "two"}}
			in.LayerIDs = []string{"two", "one"}
		},
		"stamp": func(s *Scene, in *BlockoutResolutionInput) {
			s.TileLayers = []TileLayer{{ID: "one", TerrainPlacements: []TerrainPlacement{{Point: point}}}}
			in.LayerIDs = []string{"one"}
		},
		"entrance": func(s *Scene, in *BlockoutResolutionInput) {
			s.Entrances = []Entrance{{Point: point}}
			in.Entrances = s.Entrances
		},
		"exit": func(s *Scene, in *BlockoutResolutionInput) {
			s.Exits = []Exit{{Point: Point{}, Width: 2, Height: 2}}
			in.Exits = s.Exits
		},
		"profile": func(_ *Scene, in *BlockoutResolutionInput) { in.Draft.Profile = "platformer" },
		"override": func(_ *Scene, in *BlockoutResolutionInput) {
			in.Draft.CollisionOverrides = []BlockoutRegion{{"open", tile}}
		},
		"marker": func(_ *Scene, in *BlockoutResolutionInput) {
			in.Baseline.Elements = []BlockoutElement{{ID: "start", Kind: "player-spawn", TileArea: tile}}
		},
		"move": func(_ *Scene, in *BlockoutResolutionInput) {
			in.Baseline.Terrain = []BlockoutRegion{{"water", TileArea{Point{}, 1, 1}}}
		},
		"invalid draft": func(_ *Scene, in *BlockoutResolutionInput) { in.Draft.Terrain[0].Width = 3 },
	} {
		t.Run(name, func(t *testing.T) {
			s := Scene{ID: "room", Width: 2, Height: 2}
			in := BlockoutResolutionInput{ProjectID: "market", Width: 2, Height: 2, BaseRevision: "newest", Baseline: &Blockout{Profile: DefaultMovementProfile}, Draft: &Blockout{Profile: DefaultMovementProfile, Terrain: []BlockoutRegion{{"water", tile}}}}
			change(&s, &in)
			if _, err := CompareBlockout(Snapshot{Revision: "newest", Project: Project{ID: "market", Scenes: []Scene{s}}}, "room", in); !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("unsupported resolution: %v", err)
			}
		})
	}
}
