package project

import (
	"encoding/json"
	"errors"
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
