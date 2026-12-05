package project

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestAnchoredResizePreservesAuthoredRecords(t *testing.T) {
	raw := json.RawMessage(`{"width":4,"height":4,"actors":[{"id":"actor","x":7,"y":9,"width":8,"height":8,"footprint":{"x":-2,"y":3,"width":4,"height":5},"credit":9007199254740993}],"Entrances":[{"id":"landing","x":0,"y":0}],"exits":[{"id":"gate","x":1,"y":1,"width":1,"height":1}],"blockout":{"terrain":[{"kind":"water","x":1,"y":0,"width":2,"height":1}],"collisionOverrides":[{"kind":"open","x":1,"y":0,"width":1,"height":1}],"elements":[{"id":"path","kind":"patrol","x":1,"y":0,"width":1,"height":2}]},"tileLayers":[{"id":"floor","locked":true,"tiles":[{"tile":"rug","x":1,"y":0,"width":2,"height":1}]}]}`)
	before := Scene{Width: 4, Height: 4}
	next, err := resizeRoom(raw, before, &RoomSize{7, 6, "bottom-right"})
	if err != nil {
		t.Fatal(err)
	}
	var room Scene
	if err := json.Unmarshal(next, &room); err != nil {
		t.Fatal(err)
	}
	if room.Width != 7 || room.Height != 6 || room.Entrances[0].Point != (Point{3, 2}) || room.Exits[0].Point != (Point{4, 3}) ||
		room.Actors[0].Point != (Point{31, 25}) || room.Actors[0].Footprint.Point != (Point{-2, 3}) ||
		room.Blockout.Terrain[0].Point != (Point{4, 2}) || room.Blockout.CollisionOverrides[0].Point != (Point{4, 2}) ||
		room.Blockout.Elements[0].Point != (Point{4, 2}) || room.TileLayers[0].Tiles[0].Point != (Point{4, 2}) || !room.TileLayers[0].Locked || !strings.Contains(string(next), "9007199254740993") {
		t.Fatalf("unexpected translated room: %s", next)
	}
	restored, err := resizeRoom(next, room, &RoomSize{4, 4, "bottom-right"})
	if err != nil || string(restored) != string(raw) {
		t.Fatalf("inverse resize: %s %v", restored, err)
	}
	if _, err = resizeRoom(raw, before, &RoomSize{3, 4, "bottom-right"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("accepted clipped entrance: %v", err)
	}
}

func TestAnchoredResizeMovesCameraBounds(t *testing.T) {
	raw := json.RawMessage(`{"width":4,"height":4,"options":{"bounds":{"x":0,"y":1,"width":2,"height":2}}}`)
	before := Scene{Width: 4, Height: 4}
	grown, err := resizeRoom(raw, before, &RoomSize{7, 6, "bottom-right"})
	if err != nil {
		t.Fatal(err)
	}
	var room Scene
	if err := json.Unmarshal(grown, &room); err != nil {
		t.Fatal(err)
	}
	if *room.Options.Bounds != (TileArea{Point{3, 3}, 2, 2}) {
		t.Fatalf("camera bounds after growth: %+v", room.Options.Bounds)
	}
	restored, err := resizeRoom(grown, room, &RoomSize{4, 4, "bottom-right"})
	if err != nil || string(restored) != string(raw) {
		t.Fatalf("inverse resize: %s, %v", restored, err)
	}
	if _, err := resizeRoom(raw, before, &RoomSize{3, 4, "top-right"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("accepted clipped camera bounds: %v", err)
	}
}

func TestResizeRetryRecognizesOnlyTheCommittedRoom(t *testing.T) {
	project, err := Create(CreateInput{Name: "Forest", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(project.Path, AddSceneInput{BaseRevision: project.Revision, Name: "Grove", Width: 4, Height: 4})
	if err != nil {
		t.Fatal(err)
	}
	resize := SceneActionInput{Action: "resize", BaseRevision: room.Revision, Size: &RoomSize{6, 5, "bottom-right"}, ResizeWriteID: "resize-first"}
	grown, err := ApplySceneAction(project.Path, room.SceneID, resize)
	if err != nil {
		t.Fatal(err)
	}
	other, err := AddScene(project.Path, AddSceneInput{BaseRevision: grown.Revision, Name: "Summit", Width: 4, Height: 4})
	if err != nil {
		t.Fatal(err)
	}
	replayed, err := ApplySceneAction(project.Path, room.SceneID, resize)
	if err != nil || replayed.Revision != other.Revision || replayed.SceneID != room.SceneID {
		t.Fatalf("replayed resize: %+v, %v", replayed, err)
	}
	differentWriter := resize
	differentWriter.ResizeWriteID = "resize-second"
	differentAnchor := resize
	differentAnchor.Size = &RoomSize{6, 5, "top-left"}
	for _, input := range []SceneActionInput{differentWriter, differentAnchor} {
		if _, err := ApplySceneAction(project.Path, room.SceneID, input); !errors.Is(err, ErrStaleRevision) {
			t.Fatalf("accepted different request: %v", err)
		}
	}
	paint := SceneActionInput{Action: "blockout", BaseRevision: other.Revision, Blockout: []BlockoutEdit{
		{Op: "paint", Kind: "water", Area: &TileArea{Point{5, 4}, 1, 1}},
	}}
	edited, err := ApplySceneAction(project.Path, room.SceneID, paint)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ApplySceneAction(project.Path, room.SceneID, resize); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("accepted changed room: %v", err)
	}
	latest, err := Load(project.Path)
	if err != nil || latest.Revision != edited.Revision {
		t.Fatalf("retry changed the saved revision: %s, %v", latest.Revision, err)
	}
}
