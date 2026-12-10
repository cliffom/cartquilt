package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"cartquilt/internal/testutil"
)

func TestActorFootprintEditsPreserveRecord(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 6, Height: 5})
	if err != nil {
		t.Fatal(err)
	}
	apply := func(edit ArtworkEdit) (SceneResult, error) {
		return ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: room.Revision, Action: "artwork", Artwork: &edit})
	}
	placed, err := apply(ArtworkEdit{Op: "place-sprite", Sprite: starterCourier, Area: &TileArea{Point{2, 2}, 1, 1}})
	if err != nil {
		t.Fatal(err)
	}
	room = placed
	original := placed.Project.Scenes[0].Actors[0]
	move := Point{24, 16}
	update := ArtworkEdit{Op: "edit-actor", ActorID: original.ID, Position: &move, Footprint: &ActorFootprint{Point{-2, 5}, 3, 0}}
	if _, err := apply(update); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid footprint: %v", err)
	}
	update.Footprint.Height = 4
	room, err = apply(update)
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := Load(created.Path)
	if err != nil {
		t.Fatal(err)
	}
	got := reopened.Project.Scenes[0].Actors[0]
	if got.Point != move || got.Footprint == nil || *got.Footprint != *update.Footprint {
		t.Fatalf("saved actor geometry: %+v", got)
	}
	got.Point, got.Footprint = original.Point, nil
	if got != original {
		t.Fatalf("unrelated actor fields changed: %+v", got)
	}
	update.Footprint = nil
	cleared, err := apply(update)
	if err != nil || cleared.Project.Scenes[0].Actors[0].Footprint != nil {
		t.Fatalf("clear footprint: %v", err)
	}
}

func TestArtworkPersistsLayersAndPlacedCourier(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room demo", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 6, Height: 5})
	if err != nil {
		t.Fatal(err)
	}
	initial := room.Revision
	apply := func(edit ArtworkEdit) Scene {
		t.Helper()
		updated, err := ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: room.Revision, Action: "artwork", Artwork: &edit})
		if err != nil {
			t.Fatal(err)
		}
		room = updated
		return room.Project.Scenes[0]
	}
	ground := apply(ArtworkEdit{Op: "add-layer", Name: "Ground"}).TileLayers[0].ID
	apply(ArtworkEdit{Op: "paint", LayerID: ground, Tile: "floor", Area: &TileArea{Point{1, 1}, 4, 3}})
	apply(ArtworkEdit{Op: "paint", LayerID: ground, Tile: "doorway", Area: &TileArea{Point{2, 1}, 1, 1}})
	props := apply(ArtworkEdit{Op: "add-layer", Name: "Props"}).TileLayers[1].ID
	apply(ArtworkEdit{Op: "paint", LayerID: props, Tile: "rug", Area: &TileArea{Point{2, 1}, 1, 1}})
	apply(ArtworkEdit{Op: "lower-layer", LayerID: props})
	apply(ArtworkEdit{Op: "toggle-layer", LayerID: props})
	apply(ArtworkEdit{Op: "place-sprite", Sprite: starterCourier, Area: &TileArea{Point{2, 2}, 1, 1}})

	for _, attempt := range []struct {
		revision string
		edit     ArtworkEdit
		want     error
	}{
		{initial, ArtworkEdit{Op: "remove-layer", LayerID: ground}, ErrStaleRevision},
		{room.Revision, ArtworkEdit{Op: "place-sprite", Sprite: starterCourier, Area: &TileArea{Point{5, 4}, 1, 1}}, ErrInvalidInput},
		{room.Revision, ArtworkEdit{Op: "paint", LayerID: props, Tile: "floor", Area: &TileArea{Point{1, 1}, 1, 1}}, ErrInvalidInput},
	} {
		_, err := ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: attempt.revision, Action: "artwork", Artwork: &attempt.edit})
		if !errors.Is(err, attempt.want) {
			t.Fatalf("apply %s: got %v, want %v", attempt.edit.Op, err, attempt.want)
		}
	}
	snapshot, err := Load(created.Path)
	if err != nil {
		t.Fatal(err)
	}
	scene := snapshot.Project.Scenes[0]
	if snapshot.Revision != room.Revision || scene.Blockout != nil || len(scene.TileLayers) != 2 {
		t.Fatalf("unexpected saved room: %+v", scene)
	}
	if layer := scene.TileLayers[0]; layer.ID != props || !layer.Hidden || len(layer.Tiles) != 1 {
		t.Fatalf("unexpected overlay: %+v", layer)
	}
	if layer := scene.TileLayers[1]; layer.ID != ground || layer.Tiles[len(layer.Tiles)-1].Tile != "doorway" {
		t.Fatalf("unexpected ground: %+v", layer)
	}
	if len(scene.Actors) != 1 || scene.Actors[0].Sprite != starterCourier || scene.Actors[0].Point != (Point{16, 16}) {
		t.Fatalf("unexpected actors: %+v", scene.Actors)
	}
	id := scene.Actors[0].ID
	if actor := apply(ArtworkEdit{Op: "move-actor", ActorID: id, Position: &Point{4, 8}}).Actors[0]; actor.Point != (Point{4, 8}) {
		t.Fatalf("unexpected actor position: %+v", actor)
	}
	if got := apply(ArtworkEdit{Op: "remove-actor", ActorID: id}); len(got.Actors) != 0 || len(got.TileLayers) != 2 {
		t.Fatalf("unexpected scene after removing actor: %+v", got)
	}

	placement := ArtworkEdit{Op: "place-sprite", Sprite: starterCourier, ActorID: "actor-client", Area: &TileArea{Point{2, 2}, 1, 1}}
	if actor := apply(placement).Actors[0]; actor.ID != placement.ActorID {
		t.Fatalf("placement changed the supplied actor ID: %q", actor.ID)
	}
	for _, id := range []string{placement.ActorID, "invalid id"} {
		placement.ActorID = id
		_, err := ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: room.Revision, Action: "artwork", Artwork: &placement})
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("place with unavailable actor ID %q: %v", id, err)
		}
	}
	unchanged, err := Load(created.Path)
	if err != nil || unchanged.Revision != room.Revision {
		t.Fatalf("rejected sprite placement changed the project: %v", err)
	}
}

func TestActorHistoryCanReplaySpentRevisions(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 6, Height: 5})
	if err != nil {
		t.Fatal(err)
	}
	apply := func(revision string, edit ArtworkEdit) (SceneResult, error) {
		return ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: revision, Action: "artwork", Artwork: &edit})
	}
	placed, err := apply(room.Revision, ArtworkEdit{Op: "place-sprite", Sprite: starterCourier, Area: &TileArea{Point{2, 2}, 1, 1}})
	if err != nil {
		t.Fatal(err)
	}
	actor := placed.Project.Scenes[0].Actors[0]
	remove := ArtworkEdit{Op: "remove-actor", ActorID: actor.ID, HistoryWriteID: "history-remove"}
	removed, err := apply(placed.Revision, remove)
	if err != nil || removed.RemovedActor == "" || removed.ActorHistoryReplayed {
		t.Fatalf("remove receipt: %+v, %v", removed, err)
	}
	index := 0
	restore := ArtworkEdit{Op: "restore-actor", ActorRecord: removed.RemovedActor, ActorIndex: &index, HistoryWriteID: "history-restore", RemovalWriteID: remove.HistoryWriteID}
	restoreInput := RestoreArtworkInput{BaseRevision: removed.Revision, Actor: &restore}
	wrongRecord := restore
	wrongRecord.ActorRecord = strings.Replace(wrongRecord.ActorRecord, "Courier", "Other", 1)
	if _, err := RestoreArtwork(created.Path, room.SceneID, RestoreArtworkInput{BaseRevision: removed.Revision, Actor: &wrongRecord}); !errors.Is(err, ErrActorRemovalChanged) {
		t.Fatalf("restoring a different record from the tracked removal: %v", err)
	}
	restored, err := RestoreArtwork(created.Path, room.SceneID, restoreInput)
	if err != nil || restored.ActorHistoryReplayed || restored.Revision == placed.Revision {
		t.Fatalf("restore must advance the revision: %+v, %v", restored, err)
	}
	replayed, err := apply(placed.Revision, remove)
	if err != nil || !replayed.ActorHistoryReplayed || replayed.Revision != restored.Revision ||
		replayed.RemovedActor != removed.RemovedActor || !slices.Equal(replayed.Project.Scenes[0].Actors, []Actor{actor}) {
		t.Fatalf("delayed undo must replay its receipt without removing the restored actor: %+v, %v", replayed, err)
	}
	replayed, err = RestoreArtwork(created.Path, room.SceneID, restoreInput)
	if err != nil || !replayed.ActorHistoryReplayed || replayed.Revision != restored.Revision {
		t.Fatalf("replaying redo must not write again: %+v, %v", replayed, err)
	}
	remove.ActorID = "another-actor"
	if _, err := apply(restored.Revision, remove); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("reusing a history write ID for a different command: %v", err)
	}

	latest := restored
	var placement ArtworkEdit
	for index := range actorHistoryReceiptLimit {
		placement = ArtworkEdit{
			Op: "place-sprite", Sprite: starterCourier, Area: &TileArea{Point{2, 2}, 1, 1},
			ActorID: fmt.Sprintf("actor-rollover-%d", index), HistoryWriteID: fmt.Sprintf("history-rollover-%d", index),
		}
		latest, err = apply(latest.Revision, placement)
		if err != nil {
			t.Fatal(err)
		}
	}
	replayed, err = RestoreArtwork(created.Path, room.SceneID, restoreInput)
	if err != nil || !replayed.ActorHistoryReplayed || replayed.Revision != latest.Revision {
		t.Fatalf("live restore must replay after the recent receipt expires: %+v, %v", replayed, err)
	}
	copied, err := ApplySceneAction(created.Path, room.SceneID, SceneActionInput{BaseRevision: latest.Revision, Action: "duplicate"})
	if err != nil {
		t.Fatal(err)
	}
	// Neither a recent receipt nor the live actor's receipt belongs to the duplicate.
	if _, err := RestoreArtwork(created.Path, copied.SceneID, restoreInput); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("duplicate retained a live insertion receipt: %v", err)
	}
	_, err = ApplySceneAction(created.Path, copied.SceneID, SceneActionInput{BaseRevision: latest.Revision, Action: "artwork", Artwork: &placement})
	if !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("duplicate retained a recent history receipt: %v", err)
	}
}

func TestArtworkMoveKeepsOtherRegionsAndRejectsOverlap(t *testing.T) {
	original := PaintedTile{Tile: "floor", TileArea: TileArea{Point{1, 1}, 2, 1}}
	wall := PaintedTile{Tile: "wall", TileArea: TileArea{Point{4, 1}, 1, 1}}
	scene := Scene{Width: 6, Height: 4, TileLayers: []TileLayer{{ID: "room", Tiles: []PaintedTile{original, wall}}}}
	edit := ArtworkEdit{Op: "move-tile", LayerID: "room", Tile: "floor", Area: &original.TileArea, Position: &Point{3, 1}}
	if _, err := editTileLayers("", Project{}, scene, edit); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected overlapping move to fail: %v", err)
	}
	edit.Position = &Point{5, 2}
	if _, err := editTileLayers("", Project{}, scene, edit); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected out-of-bounds move to fail: %v", err)
	}
	edit.Position = &Point{2, 1}
	layers, err := editTileLayers("", Project{}, scene, edit)
	if err != nil || layers[0].Tiles[0].Point != *edit.Position ||
		layers[0].Tiles[0].Width != original.Width || layers[0].Tiles[1] != wall {
		t.Fatalf("unexpected moved layer: %+v, %v", layers, err)
	}
}

func TestMoveSelectedCellsAcrossPaintStrokes(t *testing.T) {
	scene := Scene{Width: 8, Height: 4}
	layer := TileLayer{ID: "room", Tiles: []PaintedTile{
		{Tile: "floor", TileArea: TileArea{Point{1, 1}, 3, 2}},
		{Tile: "wall", TileArea: TileArea{Point{4, 0}, 1, 3}},
	}}
	edit := ArtworkEdit{Area: &TileArea{Point{2, 1}, 3, 1}, Position: &Point{4, 3}}
	result, err := moveSelectedTiles(scene, layer, edit)
	if err != nil {
		t.Fatal(err)
	}
	grid := make([]string, scene.Height)
	for y := range grid {
		for x := range scene.Width {
			value := "."
			for _, tile := range result {
				if tile.overlaps(TileArea{Point{x, y}, 1, 1}) {
					if value != "." {
						t.Fatal("overlapping tiles")
					}
					value = tile.Tile[:1]
				}
			}
			grid[y] += value
		}
	}
	want := []string{"....w...", ".f......", ".fffw...", "....ffw."}
	for y := range want {
		if grid[y] != want[y] {
			t.Fatalf("row %d = %s, want %s", y, grid[y], want[y])
		}
	}
	edit.Position = &Point{0, 1}
	if _, err := moveSelectedTiles(scene, layer, edit); !errors.Is(err, ErrInvalidInput) {
		t.Fatal("move should protect unselected cells")
	}
	edit.Position = &edit.Area.Point
	unchanged, err := moveSelectedTiles(scene, layer, edit)
	if err != nil || !slices.Equal(unchanged, layer.Tiles) {
		t.Fatalf("zero-distance move changed the stored regions: %+v, %v", unchanged, err)
	}
}

func TestWorkbenchArtworkRestoreResolvesNewTilesAndAdvancesRevision(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room demo", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 6, Height: 5})
	if err != nil {
		t.Fatal(err)
	}
	layer := TileLayer{ID: "ground", Name: "Ground", Tiles: []PaintedTile{
		{Tile: "tile:missing.png", TileArea: TileArea{Point{1, 1}, 2, 1}},
	}}
	input := RestoreArtworkInput{BaseRevision: room.Revision, Layers: []TileLayer{layer}, AdvanceRevision: true}
	if _, err := RestoreArtwork(created.Path, room.SceneID, input); err == nil {
		t.Fatal("restored a newly referenced tile that is missing from the project")
	}
	layer.Tiles[0].Tile = "floor"
	painted, err := RestoreArtwork(created.Path, room.SceneID, input)
	if err != nil {
		t.Fatal(err)
	}
	input.BaseRevision = painted.Revision
	repeated, err := RestoreArtwork(created.Path, room.SceneID, input)
	if err != nil {
		t.Fatal(err)
	}
	if repeated.Revision == painted.Revision || repeated.Project.Scenes[0].TileLayers[0].Tiles[0] != layer.Tiles[0] {
		t.Fatal("restoring identical artwork must advance the workbench revision and keep the saved tiles")
	}
	if _, err := RestoreArtwork(created.Path, room.SceneID, input); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("old artwork revision can still write: %v", err)
	}
}

func TestNewTileRegionsSkipShiftedImportedTiles(t *testing.T) {
	imported := func(id, x int) PaintedTile {
		return PaintedTile{
			Tile:     fmt.Sprintf("tile:asset-%032x", id),
			TileArea: TileArea{Point: Point{X: x}, Width: 1, Height: 1},
		}
	}
	saved := []PaintedTile{imported(1, 0), imported(2, 1), imported(3, 2), imported(4, 3)}
	repainted := imported(5, 0)
	next := []PaintedTile{saved[1], saved[2], saved[3], repainted}
	if got := slices.Collect(newTileRegions(saved, next)); !slices.Equal(got, []PaintedTile{repainted}) {
		t.Fatalf("regions requiring asset validation after repaint: %+v", got)
	}

	moved := saved[2]
	moved.X = 4
	next = []PaintedTile{saved[3], saved[1], moved, saved[0]}
	if got := slices.Collect(newTileRegions(saved, next)); !slices.Equal(got, []PaintedTile{moved}) {
		t.Fatalf("regions requiring asset validation after a move: %+v", got)
	}
}

func TestMissingTileMayRetainOnlyItsPreviouslySavedCells(t *testing.T) {
	created, err := Create(CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(created.Path, AddSceneInput{BaseRevision: created.Revision, Name: "Room", Width: 6, Height: 5})
	if err != nil {
		t.Fatal(err)
	}
	missing := func(x, width int) PaintedTile {
		return PaintedTile{Tile: "tile:missing.png", TileArea: TileArea{Point{x, 1}, width, 1}}
	}
	layer := func(id string, tiles ...PaintedTile) TileLayer {
		return TileLayer{ID: id, Name: id, Tiles: tiles}
	}
	room.Project.Scenes[0].TileLayers = []TileLayer{layer("ground", missing(1, 1), missing(2, 2))}
	data, err := json.Marshal(room.Project)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(created.Path, data, 0600); err != nil {
		t.Fatal(err)
	}
	seeded, err := Load(created.Path)
	if err != nil {
		t.Fatal(err)
	}

	for _, candidate := range []TileLayer{
		layer("ground", missing(1, 4)),
		layer("ground", missing(2, 3)),
		layer("details", missing(1, 3)),
	} {
		_, err := RestoreArtwork(created.Path, room.SceneID, RestoreArtworkInput{
			BaseRevision: seeded.Revision, AdvanceRevision: true, Layers: []TileLayer{candidate},
		})
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("new coverage for missing tile on %q: %v", candidate.ID, err)
		}
	}
	updated, err := RestoreArtwork(created.Path, room.SceneID, RestoreArtworkInput{
		BaseRevision: seeded.Revision, AdvanceRevision: true,
		Layers: []TileLayer{layer("ground", missing(1, 3))},
	})
	if err != nil || !slices.Equal(updated.Project.Scenes[0].TileLayers[0].Tiles, []PaintedTile{missing(1, 3)}) {
		t.Fatalf("compacting unchanged missing tile coverage: %+v, %v", updated, err)
	}
}

func TestSceneImagesStayWithinTheProjectDirectory(t *testing.T) {
	for _, tc := range []struct {
		name             string
		absolute, inside bool
	}{
		{"relative inside", false, true},
		{"absolute inside", true, true},
		{"relative outside", false, false},
		{"absolute outside", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
			if err != nil {
				t.Fatal(err)
			}
			dir := filepath.Dir(saved.Path)
			image := filepath.Join(dir, "willow.png")
			target := "room-background.png"
			if !tc.inside {
				target = filepath.Join("..", target)
			}
			targetPath := filepath.Join(dir, target)
			if err := os.Rename(image, targetPath); err != nil {
				t.Fatal(err)
			}
			if tc.absolute {
				target = targetPath
			}
			testutil.Symlink(t, target, image)
			file, err := OpenSceneImage(saved.Path, "willow.png")
			if file != nil {
				file.Close()
			}
			if (err == nil) != tc.inside {
				t.Errorf("open backdrop: %v", err)
			}
			_, err = ExportTiledScene(saved.Path, "willow-bank", nil)
			if (err == nil) != tc.inside {
				t.Errorf("export scene: %v", err)
			}
		})
	}
}

func TestDenseArtworkRestorePreservesOpaqueManifestData(t *testing.T) {
	path, _, layers := denseArtworkSaveFixture(t, false)
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	const otherScene = `"otherScene" : {"magnitude":900719925474099312345, "label":"<unescaped>"}`
	const futureProject = `"futureProject" : {"magnitude":900719925474099312346}`
	const editedScene = `"editedScene":{"label":"<unescaped>","magnitude":900719925474099312347}`
	data = bytes.Replace(data, []byte(`"id": "room-0"`), []byte(editedScene+`, "id": "room-0"`), 1)
	data = bytes.Replace(data, []byte(`"id": "room-1"`), []byte(otherScene+`, "id": "room-1"`), 1)
	data = bytes.Replace(data, []byte(`"version": 1`), []byte(futureProject+`, "version": 1`), 1)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	original, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	layers[0].Tiles[0].Tile = "rug"
	input := RestoreArtworkInput{BaseRevision: original.Revision, Layers: layers, AdvanceRevision: true}
	result, err := RestoreArtwork(path, "room-0", input)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, metadata := range []string{otherScene, futureProject} {
		if !bytes.Contains(saved, []byte(metadata)) {
			t.Fatalf("artwork save changed opaque metadata %s", metadata)
		}
	}
	if !bytes.Contains(saved, []byte(`"editedScene": {"label":"<unescaped>","magnitude":900719925474099312347}`)) {
		t.Fatal("artwork save changed the edited scene's opaque field value")
	}
	if result.Project.Scenes[0].TileLayers[0].Tiles[0].Tile != "rug" {
		t.Fatal("artwork save lost the edited cell")
	}
	if _, err := RestoreArtwork(path, "room-0", input); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("stale artwork restore: %v", err)
	}
}
