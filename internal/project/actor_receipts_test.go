package project

import (
	"bytes"
	"errors"
	"image"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestGuardedActorReceipt(t *testing.T) {
	for _, scenario := range []string{"compatible", "escaped", "same actor", "ambiguous order", "identity reused", "scene removed", "unsupported", "unidentified"} {
		t.Run(scenario, func(t *testing.T) {
			root := t.TempDir()
			for _, key := range []string{"HOME", "LocalAppData", "XDG_CACHE_HOME"} {
				t.Setenv(key, root)
			}
			created, err := Create(CreateInput{Path: filepath.Join(root, "project"), Name: "Room"})
			if err != nil {
				t.Fatal(err)
			}
			path := created.Path
			room, err := AddScene(path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 20, Height: 14})
			if err != nil {
				t.Fatal(err)
			}
			seed := []Actor{}
			var insert []ActorChange
			for i, id := range []string{"one", "two", "three", "four"} {
				actor := Actor{ID: id, Name: "Courier", Sprite: starterCourier, Point: Point{X: i * 16, Y: 8}, Width: 12, Height: 16, Footprint: &ActorFootprint{Point: Point{1, 4}, Width: 6, Height: 8}}
				seed = append(seed, actor)
				insert = append(insert, ActorChange{Op: "insert", ActorID: id, Actor: &actor})
			}
			batch := func(revision string, changes ...ActorChange) SceneActionInput {
				return SceneActionInput{Action: "artwork", BaseRevision: revision, Artwork: &ArtworkEdit{Op: "edit-actors", ActorChanges: changes}}
			}
			placed, err := ApplySceneAction(path, room.SceneID, batch(room.Revision, insert...))
			if err != nil || len(placed.ActorReceipts) != 0 {
				t.Fatal(err)
			}
			move := func(id string, x int) ActorChange {
				return ActorChange{Op: "move", ActorID: id, Position: &Point{x, 8}}
			}
			if scenario == "escaped" {
				for i := range seed {
					seed[i].Name = "Rock & Roll <tour>"
				}
				data, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, bytes.ReplaceAll(data, []byte("Courier"), []byte(seed[0].Name)), 0600); err != nil {
					t.Fatal(err)
				}
				loaded, err := Load(path)
				if err != nil {
					t.Fatal(err)
				}
				placed.Revision = loaded.Revision
			}
			edit := batch(placed.Revision, move("one", 8), ActorChange{Op: "remove", ActorID: "two"}, move("three", 32))
			if scenario == "unsupported" {
				edit.Artwork = &ArtworkEdit{Op: "edit-actor", ActorID: "one", Position: &Point{8, 8}}
			}
			edited, err := ApplyAgentSceneAction(path, room.SceneID, edit, true)
			if err != nil || len(edited.ActorReceipts) != 1 {
				t.Fatalf("missing commit: %v %+v", err, edited.ActorReceipts)
			}
			receipt := edited.ActorReceipts[0]
			if receipt.Origin != "Live MCP" || receipt.BaseRevision != placed.Revision || receipt.Revision != edited.Revision || receipt.SceneID != room.SceneID {
				t.Fatal(receipt)
			}
			if scenario != "unsupported" && (len(receipt.Effects) != 2 || receipt.Effects[0].ActorID != "one" || receipt.Effects[1].ActorID != "two" || receipt.Effects[1].After != nil) {
				t.Fatalf("expected only changed IDs: %+v", receipt.Effects)
			}
			read := func() []byte {
				t.Helper()
				data, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				return data
			}
			if data := read(); bytes.Contains(data, []byte("actorReceipts")) || bytes.Contains(data, []byte(receipt.ID)) || bytes.Contains(data, []byte("Live MCP")) {
				t.Fatal("receipt leaked into game data")
			}
			input := RevertActorInput{BaseRevision: edited.Revision, SceneID: room.SceneID, ReceiptID: receipt.ID}
			other := batch(edited.Revision, move("four", 64))
			switch scenario {
			case "same actor":
				other = batch(edited.Revision, move("one", 9), move("four", 64))
			case "identity reused":
				other = batch(edited.Revision, insert[1])
			case "ambiguous order":
				other = batch(edited.Revision, ActorChange{ActorID: "three", Op: "remove"})
			case "scene removed":
				other = SceneActionInput{BaseRevision: edited.Revision, Action: "delete"}
			case "unidentified":
				clone := filepath.Join(root, "clone.json")
				if err := os.WriteFile(clone, read(), 0600); err != nil {
					t.Fatal(err)
				}
				if _, err := RevertActorChange(clone, input, "Editor"); err == nil {
					t.Fatal("copied receipt accepted")
				}
				if err := os.Rename(clone, path); err != nil {
					t.Fatal(err)
				}
				if _, err := RevertActorChange(path, input, "Editor"); err == nil {
					t.Fatal("replacement project accepted")
				}
				return
			}
			next, err := ApplySceneAction(path, room.SceneID, other)
			if err != nil {
				t.Fatal(err)
			}
			kept := read()
			if _, err := RevertActorChange(path, input, "Editor"); !errors.Is(err, ErrStaleRevision) {
				t.Fatalf("stale request: %v", err)
			}
			input.BaseRevision = next.Revision
			reversed, err := RevertActorChange(path, input, "Editor")
			if scenario != "compatible" && scenario != "escaped" {
				if !errors.Is(err, ErrActorBatchChanged) || !bytes.Equal(read(), kept) {
					t.Fatalf("expected atomic rejection, got %v", err)
				}
				return
			}
			seed[3].X = 64
			if err != nil || len(reversed.ActorReceipts) != 2 || reversed.ActorReceipts[0].Reverts != receipt.ID || !reflect.DeepEqual(reversed.Project.Scenes[0].Actors, seed) {
				t.Fatalf("restore actor records and order: %+v %v", reversed, err)
			}
			kept = read()
			replayed, err := RevertActorChange(path, input, "MCP")
			if err != nil || !replayed.ActorHistoryReplayed || !reflect.DeepEqual(replayed.ActorReceipts, reversed.ActorReceipts) || !bytes.Equal(read(), kept) {
				t.Fatalf("replay: %v", err)
			}
			input.BaseRevision = reversed.Revision
			if _, err := RevertActorChange(path, input, "MCP"); !errors.Is(err, ErrActorBatchChanged) {
				t.Fatal("a spent receipt cannot be applied against a fresh revision")
			}
			input.ReceiptID = reversed.ActorReceipts[0].ID
			reapplied, err := RevertActorChange(path, input, "MCP")
			if err != nil || !reflect.DeepEqual(reapplied.Project, next.Project) {
				t.Fatalf("reversal lacked its own inverse: %v", err)
			}
			if reapplied.Revision == next.Revision {
				t.Fatal("reversal of reversal reused a previous revision")
			}
			if _, err := ApplySceneAction(path, room.SceneID, batch(next.Revision, move("one", 10))); !errors.Is(err, ErrStaleRevision) {
				t.Fatalf("expected stale write after reversal of reversal, got %v", err)
			}
		})
	}
}

func TestActorLogRequiresManifestIdentity(t *testing.T) {
	if (actorLog{Revision: "same"}).matches("same", [2]uint64{}) {
		t.Fatal("unavailable file identity accepted as evidence of attribution")
	}
}

func TestActorReceiptsSurviveSceneRetries(t *testing.T) {
	root := t.TempDir()
	for _, key := range []string{"HOME", "LocalAppData", "XDG_CACHE_HOME"} {
		t.Setenv(key, root)
	}
	start, err := CreateStarter(filepath.Join(root, "project"))
	if err != nil {
		t.Fatal(err)
	}
	path := start.Path
	move := SceneActionInput{BaseRevision: start.Revision, Action: "artwork", Artwork: &ArtworkEdit{
		Op: "edit-actors", ActorChanges: []ActorChange{{Op: "move", ActorID: "courier", Position: &Point{57, 66}}},
	}}
	agent, err := ApplyAgentSceneAction(path, "willow-bank", move, false)
	if err != nil || len(agent.ActorReceipts) != 1 {
		t.Fatalf("missing agent commit: %v", err)
	}
	// A retry reuses the original request, even after the first write advanced
	// the revision. Both responses need the same receipt and saved snapshot.
	revision := agent.Revision
	retry := func(name string, write func(string) (SceneResult, error)) {
		t.Helper()
		first, err := write(revision)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		replay, err := write(revision)
		if err != nil {
			t.Fatalf("%s retry: %v", name, err)
		}
		if !reflect.DeepEqual(first.ActorReceipts, agent.ActorReceipts) || !reflect.DeepEqual(replay, first) {
			t.Errorf("%s: expected identical responses with the agent receipt, got %d then %d receipts", name, len(first.ActorReceipts), len(replay.ActorReceipts))
		}
		revision = first.Revision
	}
	retry("resize", func(base string) (SceneResult, error) {
		return ApplySceneAction(path, "willow-bank", SceneActionInput{BaseRevision: base, Action: "resize", ResizeWriteID: "expand", Size: &RoomSize{Width: 23, Height: 14, Anchor: "top-left"}})
	})
	retry("create", func(base string) (SceneResult, error) {
		return AddScene(path, AddSceneInput{BaseRevision: base, SceneID: "gate", Name: "Gate", Width: 20, Height: 14})
	})
	retry("batch", func(base string) (SceneResult, error) {
		return CreateSceneBatch(path, SceneBatchInput{BaseRevision: base, Scenes: []SceneDefinition{{ID: "market", Name: "Market", Width: 20, Height: 14}}})
	})
	retry("connect", func(base string) (SceneResult, error) {
		_, result, err := SaveConnection(path, ConnectionInput{BaseRevision: base, SourceSceneID: "gate", DestinationSceneID: "market",
			ExitName: "To market", EntranceName: "From gate", Trigger: TileArea{Point: Point{3, 4}, Width: 1, Height: 1}, Arrival: Point{2, 2}})
		return result, err
	})
	retry("unchanged actor", func(base string) (SceneResult, error) {
		move.BaseRevision = base
		return ApplyAgentSceneAction(path, "willow-bank", move, false)
	})

	png, err := encodeArtworkCell(image.NewNRGBA(image.Rect(0, 0, 8, 8)))
	if err != nil {
		t.Fatal(err)
	}
	imported, err := ImportArtwork(path, ImportArtworkInput{BaseRevision: revision, Kind: "tiles", PNGName: "track.png", PNG: png})
	if err != nil {
		t.Fatal(err)
	}
	_, apply, err := PrepareTilesetUpdate(path, imported.Revision, imported.Project.ArtworkImports[0].ID, png, nil)
	if err != nil {
		t.Fatal(err)
	}
	if same, err := apply(); err != nil || !reflect.DeepEqual(same, imported) {
		t.Errorf("unchanged tileset dropped the saved snapshot or receipts: %v", err)
	}
}

func TestActorReceiptAfterUnchangedGeometry(t *testing.T) {
	root := t.TempDir()
	for _, key := range []string{"HOME", "LocalAppData", "XDG_CACHE_HOME"} {
		t.Setenv(key, root)
	}
	for _, op := range []string{"move-actor", "edit-actor", "resize"} {
		t.Run(op, func(t *testing.T) {
			initial, err := CreateStarter(filepath.Join(root, op))
			if err != nil {
				t.Fatal(err)
			}
			actor := Actor{ID: "extra", Name: "Courier", Sprite: starterCourier, Width: 12, Height: 16, Footprint: &ActorFootprint{Point: Point{1, 4}, Width: 6, Height: 8}}
			change := ActorChange{Op: "insert", ActorID: actor.ID, Actor: &actor}
			if op != "move-actor" {
				// A valid opaque record may omit zero coordinates or carry future fields.
				index := 1
				change = ActorChange{Op: "restore", ActorID: actor.ID, Index: &index, Record: `{"id":"extra","name":"Courier","sprite":"starter:courier","width":12,"height":16,"footprint":{"x":1,"y":4,"width":6,"height":8,"future":9007199254740993}}`}
			}
			placed, err := ApplyAgentSceneAction(initial.Path, "willow-bank", SceneActionInput{BaseRevision: initial.Revision, Action: "artwork", Artwork: &ArtworkEdit{Op: "edit-actors", ActorChanges: []ActorChange{change}}}, false)
			if err != nil || len(placed.ActorReceipts) != 1 {
				t.Fatalf("insert: %v", err)
			}
			edit := ArtworkEdit{Op: op, ActorID: actor.ID, Position: &actor.Point}
			if op == "edit-actor" {
				edit.Footprint = actor.Footprint
				edit.HistoryWriteID = "unchanged-geometry"
			}
			input := SceneActionInput{Action: "artwork", BaseRevision: placed.Revision, Artwork: &edit}
			if op == "resize" {
				input = SceneActionInput{Action: "resize", BaseRevision: placed.Revision, Size: &RoomSize{Width: 23, Height: 14, Anchor: "top-left"}}
			}
			same, err := ApplySceneAction(initial.Path, "willow-bank", input)
			if err != nil || !reflect.DeepEqual(same.ActorReceipts, placed.ActorReceipts) {
				t.Fatalf("unchanged geometry invalidated the receipt: %v", err)
			}
			reversed, err := RevertActorChange(initial.Path, RevertActorInput{SceneID: "willow-bank", BaseRevision: same.Revision, ReceiptID: placed.ActorReceipts[0].ID}, "Editor")
			if err != nil || !reflect.DeepEqual(reversed.Project.Scenes[0].Actors, initial.Project.Scenes[0].Actors) {
				t.Fatalf("unchanged geometry no longer reversible: %v", err)
			}
		})
	}
}
