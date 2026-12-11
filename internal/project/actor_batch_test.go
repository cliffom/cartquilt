package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestActorBatchValidatesInsertedSpriteImages(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 8, Height: 8})
	if err != nil {
		t.Fatal(err)
	}
	root := filepath.Dir(created.Path)
	loose := filepath.Join(root, "assets", "sprites")
	if err := os.MkdirAll(loose, 0700); err != nil {
		t.Fatal(err)
	}
	var data bytes.Buffer
	if err := png.Encode(&data, image.NewNRGBA(image.Rect(0, 0, 12, 16))); err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{filepath.Join(loose, "local.png"), filepath.Join(root, "legacy.png")} {
		if err := os.WriteFile(file, data.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	legacy := Actor{ID: "legacy", Name: "Legacy", Sprite: "legacy.png", Width: 12, Height: 16}
	apply := func(revision string, changes ...ActorChange) (SceneResult, error) {
		return ApplySceneAction(created.Path, room.SceneID, SceneActionInput{
			BaseRevision: revision, Action: "artwork", Artwork: &ArtworkEdit{Op: "edit-actors", ActorChanges: changes},
		})
	}
	insertLegacy := ActorChange{Op: "insert", ActorID: legacy.ID, Actor: &legacy}
	for _, tc := range []struct {
		name, sprite, message string
		width                 int
	}{
		{"missing file", "sprite:missing.png", "artwork file is unavailable", 12},
		{"stale dimensions", "sprite:local.png", "dimensions must match", 8},
	} {
		t.Run(tc.name, func(t *testing.T) {
			actor := Actor{ID: "new", Name: "New", Sprite: tc.sprite, Width: tc.width, Height: 16}
			if _, err := apply(room.Revision, insertLegacy, ActorChange{Op: "insert", ActorID: actor.ID, Actor: &actor}); !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), tc.message) {
				t.Fatalf("expected rejected insertion, got %v", err)
			}
			saved, err := Load(created.Path)
			if err != nil || saved.Revision != room.Revision || len(saved.Project.Scenes[0].Actors) != 0 {
				t.Fatalf("rejected insertion changed the scene: %v", err)
			}
		})
	}
	t.Run("a restore cannot add a missing sprite", func(t *testing.T) {
		missing := Actor{ID: "missing", Name: "Missing", Sprite: "sprite:missing.png", Width: 12, Height: 16}
		record, err := json.Marshal(missing)
		if err != nil {
			t.Fatal(err)
		}
		index := 1
		if _, err := apply(room.Revision, insertLegacy, ActorChange{Op: "restore", ActorID: missing.ID, Record: string(record), Index: &index}); !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), "artwork file is unavailable") {
			t.Fatalf("expected rejection of a restore with missing artwork, got %v", err)
		}
		saved, err := Load(created.Path)
		if err != nil || saved.Revision != room.Revision || len(saved.Project.Scenes[0].Actors) != 0 {
			t.Fatalf("rejected restore changed the scene: %v", err)
		}
	})
	local := Actor{ID: "new", Name: "New", Sprite: "sprite:local.png", Width: 12, Height: 16}
	scaled := Actor{ID: "scaled", Name: "Scaled", Sprite: "legacy.png", Width: 24, Height: 32, Footprint: &ActorFootprint{Point: Point{3, 4}, Width: 4, Height: 6}}
	actors := []Actor{legacy, local, scaled}
	result, err := apply(room.Revision, insertLegacy, ActorChange{Op: "insert", ActorID: local.ID, Actor: &local}, ActorChange{Op: "insert", ActorID: scaled.ID, Actor: &scaled, PreserveSize: true})
	if err != nil || !reflect.DeepEqual(result.Project.Scenes[0].Actors, actors) {
		t.Fatalf("valid images were rejected: %v", err)
	}
	removed, err := apply(result.Revision, ActorChange{Op: "remove", ActorID: scaled.ID})
	if err != nil {
		t.Fatal(err)
	}
	restored, err := apply(removed.Revision, removed.ActorBatchUndo...)
	if err != nil || !reflect.DeepEqual(restored.Project.Scenes[0].Actors, actors) {
		t.Fatalf("undo did not preserve the scaled actor: %v", err)
	}
}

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
	record := `{"id":"first","name":"First","sprite":"sprite:missing.png","Sprite":"starter:courier","width":12,"height":16,"x":7,"X":8,"y":8,"actorInsertionReceipt":{"id":"old"},"extra":{"precision":9007199254740993}}`
	room := Scene{Width: 8, Height: 8}
	index := 0
	restored, inverse, err := editActorBatch("", Project{}, room, []byte("[]"), []ActorChange{{
		Op: "restore", ActorID: "first", Record: record, Index: &index, Position: &Point{16, 8},
	}})
	if err != nil {
		t.Fatal(err)
	}
	var actors []Actor
	if err := json.Unmarshal(restored, &actors); err != nil {
		t.Fatal(err)
	}
	if len(actors) != 1 || actors[0].Sprite != starterCourier || actors[0].Point != (Point{16, 8}) ||
		!strings.Contains(string(restored), `"precision":9007199254740993`) || strings.Contains(string(restored), actorInsertionReceiptKey) ||
		len(inverse) != 1 || inverse[0].Op != "remove" {
		t.Fatalf("restored record lost the draft position or opaque data: %s", restored)
	}
}
