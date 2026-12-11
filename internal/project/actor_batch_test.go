package project

import (
	"errors"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestActorBatchRejectsPartialEditsAndReplaysInverse(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 8, Height: 8})
	if err != nil {
		t.Fatal(err)
	}
	apply := func(revision, writeID string, changes ...ActorChange) (SceneResult, error) {
		edit := ArtworkEdit{Op: "edit-actors", HistoryWriteID: writeID, ActorChanges: changes}
		return ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: revision, Action: "artwork", Artwork: &edit})
	}
	a := Actor{ID: "first", Name: "First", Sprite: starterCourier, Width: 12, Height: 16, Point: Point{8, 8}}
	b := a
	b.ID, b.Name, b.X = "second", "Second", 17
	b.Footprint = &ActorFootprint{Point: Point{1, 2}, Width: 3, Height: 4}
	placed, err := apply(room.Revision, "batch-insert", ActorChange{Op: "insert", ActorID: a.ID, Actor: &a}, ActorChange{Op: "insert", ActorID: b.ID, Actor: &b})
	if err != nil {
		t.Fatal(err)
	}
	removeFirst := ActorChange{Op: "remove", ActorID: a.ID}
	if _, err := apply(placed.Revision, "batch-invalid", removeFirst, ActorChange{Op: "move", ActorID: b.ID, Position: &Point{64, 64}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected a rejected move, got %v", err)
	}
	saved, err := Load(created.Path)
	if err != nil || saved.Revision != placed.Revision {
		t.Fatalf("rejected batch changed the saved project: %v", err)
	}
	removeSecond := ActorChange{Op: "remove", ActorID: b.ID}
	removed, err := apply(placed.Revision, "batch-remove", removeFirst, removeSecond)
	if err != nil || len(removed.Project.Scenes[0].Actors) != 0 {
		t.Fatalf("group removal: %v", err)
	}
	replayed, err := apply(placed.Revision, "batch-remove", removeFirst, removeSecond)
	if err != nil || !replayed.ActorHistoryReplayed || replayed.Revision != removed.Revision ||
		!reflect.DeepEqual(replayed.ActorBatchUndo, removed.ActorBatchUndo) {
		t.Fatalf("could not replay the original inverse: %v", err)
	}
	restored, err := apply(removed.Revision, "batch-restore", replayed.ActorBatchUndo...)
	if err != nil || !reflect.DeepEqual(restored.Project.Scenes[0].Actors, []Actor{a, b}) {
		t.Fatalf("undo did not restore draw order and footprints: %v", err)
	}
	moved, err := apply(restored.Revision, "batch-move", ActorChange{Op: "move", ActorID: b.ID, Position: &Point{32, 24}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := apply(moved.Revision, "batch-redo", restored.ActorBatchUndo...); !errors.Is(err, ErrActorBatchChanged) {
		t.Fatalf("history should retain an externally changed actor: %v", err)
	}
	saved, err = Load(created.Path)
	if err != nil || saved.Revision != moved.Revision {
		t.Fatalf("a conflicted undo changed the saved project: %v", err)
	}
}

func TestActorBatchRestoresOpaqueActorAtDraftPosition(t *testing.T) {
	record := `{"id":"first","name":"First","sprite":"starter:courier","width":12,"height":16,"x":8,"y":8,"extra":{"precision":9007199254740993}}`
	room := Scene{Width: 8, Height: 8}
	index := 0
	restored, inverse, err := editActorBatch(room, []byte("[]"), []ActorChange{{
		Op: "restore", ActorID: "first", Record: record, Index: &index, Position: &Point{16, 8},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(restored), `"precision":9007199254740993`) ||
		!strings.Contains(string(restored), `"x":16`) || len(inverse) != 1 || inverse[0].Op != "remove" {
		t.Fatalf("restored record lost the draft position or opaque data: %s", restored)
	}
}
