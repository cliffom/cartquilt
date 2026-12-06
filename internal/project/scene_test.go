package project

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"

	"cartquilt/internal/testutil"
)

func TestSceneCreationAllowsOneWriterPerRevision(t *testing.T) {
	for _, route := range []string{"same path", "manifest alias"} {
		t.Run(route, func(t *testing.T) {
			saved, err := Create(CreateInput{Name: "Loom Yard", Path: filepath.Join(t.TempDir(), "world")})
			if err != nil {
				t.Fatal(err)
			}
			secondPath := saved.Path
			if route == "manifest alias" {
				secondPath = filepath.Join(t.TempDir(), "same-world.json")
				testutil.Symlink(t, saved.Path, secondPath)
			}
			var writers sync.WaitGroup
			results := make(chan error, 2)
			start := make(chan struct{})
			for name, manifest := range map[string]string{"Riverbank": saved.Path, "Loft": secondPath} {
				writers.Go(func() {
					<-start
					_, err := AddScene(manifest, AddSceneInput{
						BaseRevision: saved.Revision, Name: name, Width: 20, Height: 18,
					})
					results <- err
				})
			}
			close(start)
			writers.Wait()
			close(results)
			writes := 0
			for err := range results {
				switch {
				case err == nil:
					writes++
				case errors.Is(err, ErrStaleRevision), errors.Is(err, ErrProjectBusy):
				default:
					t.Fatal(err)
				}
			}
			latest, err := Load(saved.Path)
			if err != nil || writes != 1 || len(latest.Project.Scenes) != 1 {
				t.Fatalf("expected one scene saved: %d writes, %+v (%v)", writes, latest, err)
			}
		})
	}
}

func TestSceneCreationRetryPreservesIdentityAndRevision(t *testing.T) {
	saved, err := Create(CreateInput{Name: "Forest", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	input := AddSceneInput{BaseRevision: saved.Revision, SceneID: "scene-forest-gate", SceneType: "logo", Name: "Gate", Width: 20, Height: 18}
	first, err := AddScene(saved.Path, input)
	if err != nil || first.SceneID != input.SceneID {
		t.Fatalf("first create: %+v, %v", first, err)
	}
	for _, revision := range []string{saved.Revision, first.Revision} {
		input.BaseRevision = revision
		replay, err := AddScene(saved.Path, input)
		if err != nil || !reflect.DeepEqual(replay, first) {
			t.Fatalf("replay: %+v, %v", replay, err)
		}
	}
	if first.Project.Scenes[0].sceneType() != "logo" {
		t.Fatal("new scene did not retain its type")
	}
	input.SceneType = "platformer"
	if _, err := AddScene(saved.Path, input); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("reused identity with different scene type: %v", err)
	}
	input.SceneType = "unknown"
	if _, err := AddScene(saved.Path, input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid scene type: %v", err)
	}
	input.SceneType = "logo"
	input.Name = "Different scene"
	if _, err := AddScene(saved.Path, input); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("reused identity with different fields: %v", err)
	}
	input.SceneID = "../bad"
	if _, err := AddScene(saved.Path, input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid identity: %v", err)
	}
	current, err := Load(saved.Path)
	if err != nil || current.Revision != first.Revision || len(current.Project.Scenes) != 1 {
		t.Fatalf("unexpected saved project: %+v, %v", current, err)
	}
}

func TestSceneCreationRetryChecksExplicitPosition(t *testing.T) {
	saved, err := Create(CreateInput{Name: "Forest", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	input := AddSceneInput{BaseRevision: saved.Revision, SceneID: "gate", Name: "Gate", Width: 20, Height: 18, World: &Point{X: -16, Y: 32}}
	first, err := AddScene(saved.Path, input)
	if err != nil {
		t.Fatal(err)
	}
	for _, revision := range []string{saved.Revision, first.Revision} {
		input.BaseRevision = revision
		for _, position := range []*Point{{X: -16, Y: 32}, nil} {
			input.World = position
			replay, err := AddScene(saved.Path, input)
			if err != nil || !reflect.DeepEqual(replay, first) {
				t.Fatalf("retry at %v: %+v, %v", position, replay, err)
			}
		}
		for _, position := range []Point{{X: 0, Y: 32}, {X: -16, Y: 0}, {}} {
			input.World = &position
			if _, err := AddScene(saved.Path, input); !errors.Is(err, ErrStaleRevision) {
				t.Fatalf("expected conflict at %+v, got %v", position, err)
			}
		}
	}
	current, err := Load(saved.Path)
	if err != nil || !reflect.DeepEqual(current, first.Snapshot) {
		t.Fatalf("retries changed the saved project: %+v, %v", current, err)
	}
}

func TestSceneCreationRejectsAnUnsafeInitialPosition(t *testing.T) {
	if strconv.IntSize == 32 {
		t.Skip("all representable world coordinates fit within the browser's safe integer range")
	}
	unsafeX := int64(maxBrowserInteger) + 1
	saved, err := Create(CreateInput{Name: "Forest", Path: filepath.Join(t.TempDir(), "forest")})
	if err != nil {
		t.Fatal(err)
	}
	_, err = AddScene(saved.Path, AddSceneInput{
		BaseRevision: saved.Revision, Name: "Gate", Width: 20, Height: 18,
		World: &Point{X: int(unsafeX)},
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid world position: %v", err)
	}
}

func TestOpenIdentifiesSceneWithInvalidWorldPosition(t *testing.T) {
	path := filepath.Join(t.TempDir(), "cartquilt.json")
	for _, value := range []string{
		strconv.FormatInt(int64(minWorldCoordinate)-1, 10),
		strconv.FormatInt(int64(maxWorldCoordinate)+1, 10),
		"9223372036854775808", // Too large to decode into an int on either architecture.
	} {
		for _, axis := range []string{"x", "y"} {
			data := fmt.Sprintf(`{"version":1,"id":"world","name":"World","scenes":[
				{"id":"good","name":"Good","width":1,"height":1,"actors":[]},
				{"world":{%q:%s},"id":"bad","name":"Bad","width":1,"height":1,"actors":[]}
			]}`, axis, value)
			if err := os.WriteFile(path, []byte(data), privateFileMode); err != nil {
				t.Fatal(err)
			}
			_, err := Open(OpenInput{Path: path})
			if err == nil || !strings.Contains(err.Error(), `scene "bad"`) || !strings.Contains(err.Error(), "World position") {
				t.Errorf("open with %s=%s: got %v", axis, value, err)
			}
		}
	}

	// A later spelling of "world" or "scenes" can hide the bad value on a
	// second decode. The original overflow still belongs to Harbor.
	const harbor = `{"World":{"x":9223372036854775808},"world":{"x":0},"id":"harbor","name":"Harbor","width":1,"height":1,"actors":[]}`
	const loft = `{"id":"loft","name":"Loft","width":1,"height":1,"actors":[],"world":{"y":9223372036854775808}}`
	for name, fields := range map[string]string{
		"overwritten world":     `"scenes":[` + harbor + `]`,
		"another invalid scene": `"scenes":[` + harbor + `,` + loft + `]`,
		"overwritten scenes":    `"Scenes":[` + harbor + `],"scenes":[` + loft + `]`,
	} {
		t.Run(name, func(t *testing.T) {
			data := `{"version":1,"id":"world","name":"World",` + fields + `}`
			if err := os.WriteFile(path, []byte(data), privateFileMode); err != nil {
				t.Fatal(err)
			}
			_, err := Open(OpenInput{Path: path})
			var field *json.UnmarshalTypeError
			if !errors.As(err, &field) || !strings.Contains(err.Error(), `scene "harbor": invalid World position`) {
				t.Fatalf("expected Harbor's original coordinate error, got %v", err)
			}
		})
	}
}

func TestSceneDimensionBoundaries(t *testing.T) {
	saved, err := Create(CreateInput{Name: "Bounds", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	for _, size := range []Point{{X: 0, Y: minSceneTiles}, {X: minSceneTiles, Y: maxSceneTiles + 1}} {
		_, err := AddScene(saved.Path, AddSceneInput{BaseRevision: saved.Revision, Name: "Invalid", Width: size.X, Height: size.Y})
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid dimensions %+v: %v", size, err)
		}
	}
	added, err := AddScene(saved.Path, AddSceneInput{BaseRevision: saved.Revision, Name: "Limit", Width: maxSceneTiles, Height: minSceneTiles})
	if err != nil {
		t.Fatal(err)
	}
	if scene := added.Project.Scenes[0]; scene.Width != maxSceneTiles || scene.Height != minSceneTiles {
		t.Fatalf("unexpected saved dimensions: %d×%d", scene.Width, scene.Height)
	}
}

func TestSceneActionsPersistUnderRevisionChecks(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	if err := os.WriteFile(path, threadvaleManifest, 0600); err != nil {
		t.Fatal(err)
	}
	initial, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	id := initial.Project.Scenes[0].ID
	apply := func(revision, target, action, name, color string) SceneResult {
		t.Helper()
		result, err := ApplySceneAction(path, target, SceneActionInput{
			BaseRevision: revision, Action: action, Name: name, Color: color,
		})
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	renamed := apply(initial.Revision, id, "rename", " Reed Bank ", "")
	if renamed.Project.Scenes[0].Name != "Reed Bank" || renamed.SceneID != id {
		t.Fatalf("rename: %+v", renamed)
	}
	_, err = ApplySceneAction(path, id, SceneActionInput{
		BaseRevision: initial.Revision, Action: "delete",
	})
	if !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("stale delete: %v", err)
	}
	colored := apply(renamed.Revision, id, "color", "", "#9ABDEF")
	if colored.Project.Scenes[0].Color != "#9abdef" {
		t.Fatalf("color: %+v", colored.Project.Scenes[0])
	}
	duplicated := apply(colored.Revision, id, "duplicate", "", "")
	source := duplicated.Project.Scenes[0]
	copy := duplicated.Project.Scenes[2]
	if duplicated.SceneID != copy.ID || copy.ID == id || copy.Name != "Reed Bank copy" || copy.Color != source.Color ||
		copy.World == source.World || copy.Art != source.Art || !reflect.DeepEqual(copy.Actors, source.Actors) {
		t.Fatalf("duplicate: %+v", copy)
	}
	reset := apply(duplicated.Revision, copy.ID, "color", "", "")
	if reset.Project.Scenes[2].Color != "" || reset.Project.Scenes[0].Color != source.Color {
		t.Fatal("reset color affected the wrong scene")
	}
	deleted := apply(reset.Revision, copy.ID, "delete", "", "")
	deleted = apply(deleted.Revision, id, "delete", "", "")
	deleted = apply(deleted.Revision, deleted.Project.Scenes[0].ID, "delete", "", "")
	loaded, err := Load(path)
	if err != nil || loaded.Revision != deleted.Revision || len(loaded.Project.Scenes) != 0 {
		t.Fatalf("reopen after deleting all scenes: %+v (%v)", loaded, err)
	}
}

func TestScenePositionIsSavedWithItsRevision(t *testing.T) {
	saved, err := Create(CreateInput{Name: "World", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	added, err := AddScene(saved.Path, AddSceneInput{BaseRevision: saved.Revision, Name: "Loom", Width: 20, Height: 18})
	if err != nil {
		t.Fatal(err)
	}
	move := SceneActionInput{BaseRevision: added.Revision, Action: "position", World: &Point{X: -52, Y: 183}}
	moved, err := ApplySceneAction(saved.Path, added.SceneID, move)
	if err != nil {
		t.Fatal(err)
	}
	_, err = ApplySceneAction(saved.Path, added.SceneID, SceneActionInput{
		BaseRevision: added.Revision, Action: "position", World: &Point{X: 2, Y: 5},
	})
	if !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("stale move: %v", err)
	}
	reopened, err := Load(saved.Path)
	if err != nil || reopened.Revision != moved.Revision || reopened.Project.Scenes[0].World != *move.World {
		t.Fatalf("reopened: %+v (%v)", reopened, err)
	}
}

func TestRepeatedWorldPlacementLeavesRoomForFullCards(t *testing.T) {
	saved, err := Create(CreateInput{Name: "Signal Route", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	revision := saved.Revision
	var placed []Scene
	for i := 0; i < 18; i++ {
		input := AddSceneInput{
			Name: fmt.Sprintf("Station %d", i), BaseRevision: revision, Width: 2 + i%5, Height: 2 + i%7,
		}
		if i == 0 {
			input.World = &Point{X: 50, Y: -100}
		}
		result, err := AddScene(saved.Path, input)
		if err != nil {
			t.Fatal(err)
		}
		revision = result.Revision
		scene := result.Project.Scenes[i]
		for _, other := range placed {
			dx, dy := scene.World.X-other.World.X, scene.World.Y-other.World.Y
			if dx < worldCardWidth+worldCardGap && dx > -worldCardWidth-worldCardGap &&
				dy < worldCardHeight(other)+worldCardGap && dy > -worldCardHeight(scene)-worldCardGap {
				t.Fatalf("overlapping cards: %s at %+v and %s at %+v", scene.Name, scene.World, other.Name, other.World)
			}
		}
		if result.Project.Scenes[0].World != (Point{X: 50, Y: -100}) {
			t.Fatal("new scene placement moved an existing card")
		}
		placed = append(placed, scene)
	}
}
