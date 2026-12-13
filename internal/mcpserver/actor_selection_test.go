package mcpserver

import (
	"cartquilt/internal/project"
	"testing"
)

func TestLiveSelectionMatchesOnlySavedActors(t *testing.T) {
	saved, err := project.OpenPath("../project/threadvale")
	if err != nil {
		t.Fatal(err)
	}
	scene := &saved.Project.Scenes[0]
	actor := scene.Actors[0]
	actor.X, actor.Y = 32, 48
	other := actor
	other.ID = "courier-east"
	other.X = 56
	scene.Actors = []project.Actor{actor, other}
	state := desktopState{ProjectID: saved.Project.ID, Revision: saved.Revision, Desk: "scene", Mode: "sprites", SceneID: scene.ID}
	selection := sharedActors{ProjectID: state.ProjectID, SceneID: scene.ID, Mode: "sprites", Layer: "actors", Revision: saved.Revision, Generation: "one", ActorIDs: []string{actor.ID, other.ID}, Units: "px", Bounds: project.TileArea{Point: actor.Point, Width: 36, Height: 16}}
	if !selection.matches(saved, state) {
		t.Fatal("same-name Couriers did not match")
	}
	for name, mutate := range map[string]func(*sharedActors){
		"revision":    func(s *sharedActors) { s.Revision = "old" },
		"project":     func(s *sharedActors) { s.ProjectID = "copy" },
		"scene":       func(s *sharedActors) { s.SceneID = "other" },
		"provisional": func(s *sharedActors) { s.ActorIDs = []string{"new", actor.ID} },
		"repeat":      func(s *sharedActors) { s.ActorIDs = []string{actor.ID, actor.ID} },
		"draft":       func(s *sharedActors) { s.ActorDraft = true },
		"units":       func(s *sharedActors) { s.Units = "tiles" },
		"bounds":      func(s *sharedActors) { s.Bounds.Width++ },
		"generation":  func(s *sharedActors) { s.Generation = "" },
	} {
		bad := selection
		mutate(&bad)
		if bad.matches(saved, state) {
			t.Errorf("accepted %s", name)
		}
	}
	scene.Actors = scene.Actors[:1]
	if selection.matches(saved, state) {
		t.Fatal("accepted a deleted actor")
	}
}
