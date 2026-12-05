package project

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

func settingsFixture(t *testing.T) (string, Snapshot) {
	t.Helper()
	data, err := os.ReadFile("../../tests/fixtures/world-options/project.json")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "project.json")
	if err = os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	opened, err := Open(OpenInput{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	return path, opened.Snapshot
}
func TestClearingMergedWorldAndSceneSettings(t *testing.T) {
	const manifest = `{"version":1,"id":"world","name":"World","Settings":{"facing":"left"},"settings":{},
		"Scenes":[{"id":"room","name":"Room","width":4,"height":4,"actors":[],"options":{"isolated":true}},
		{"id":"other","name":"Other","width":4,"height":4,"actors":[],"options":{"facing":"up"},"credit":9007199254740993}],
		"scenes":[{"Options":{"facing":"right"},"options":{}},{}]}`
	path := filepath.Join(t.TempDir(), "project.json")
	if err := os.WriteFile(path, []byte(manifest), 0600); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	room := before.Project.Scenes[0]
	if before.Project.Settings.Facing != "left" || !room.Options.Isolated || room.Options.Facing != "right" {
		t.Fatal("fixture did not merge")
	}
	saved, err := SaveSettings(path, SettingsInput{BaseRevision: before.Revision, Settings: &WorldSettings{}, SceneID: room.ID, Options: &SceneOptions{}})
	if err != nil {
		t.Fatal(err)
	}
	after, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(saved.Snapshot, after) || !reflect.DeepEqual(after.Project.Settings, &WorldSettings{}) ||
		!reflect.DeepEqual(after.Project.Scenes[0].Options, &SceneOptions{}) || !reflect.DeepEqual(before.Project.Scenes[1], after.Project.Scenes[1]) {
		t.Fatalf("unexpected reopened settings: %+v", after.Project)
	}
	data, err := os.ReadFile(path)
	if err != nil || !strings.Contains(string(data), "9007199254740993") {
		t.Fatal("lost unrelated metadata", err)
	}
}

func TestWorldSettingsContract(t *testing.T) {
	path, initial := settingsFixture(t)
	world := initial.Project.Settings
	world.Movements[1].Name = "Courtyard"
	world.Movement = "slow"
	next, err := SaveSettings(path, SettingsInput{BaseRevision: initial.Revision, Settings: world})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := SaveSettings(path, SettingsInput{BaseRevision: initial.Revision, SceneID: "pump", Options: &SceneOptions{Movement: "walk"}}); !errors.Is(err, ErrStaleRevision) {
		t.Fatal(err)
	}
	reopened, err := Open(OpenInput{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	if reopened.Revision != next.Revision || reopened.Project.Scenes[1].Options.Movement != "slow" || reopened.Project.Scenes[0].Options.Movement != "" || !reflect.DeepEqual(world, reopened.Project.Settings) {
		t.Fatal("lost profile assignment or revision")
	}
	inherited := reopened.Project.gameplay(reopened.Project.Scenes[0])
	explicit := reopened.Project.gameplay(reopened.Project.Scenes[1])
	if inherited.MovementSource != "World" || explicit.MovementSource != "Scene" || inherited.Movement.Name != "Courtyard" || explicit.Movement != inherited.Movement || inherited.Camera.ID != "follow" || explicit.Camera.ID != "fixed" {
		t.Fatalf("unexpected resolved gameplay: %+v %+v", inherited, explicit)
	}
	var cases []struct {
		Path  string
		Value any
	}
	casesJSON, err := os.ReadFile("../../tests/fixtures/world-options/invalid.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(casesJSON, &cases); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		t.Run(c.Path, func(t *testing.T) {
			var value map[string]any
			if err := json.Unmarshal(raw, &value); err != nil {
				t.Fatal(err)
			}
			var node any = value
			keys := strings.Split(c.Path, ".")
			for _, k := range keys[:len(keys)-1] {
				switch v := node.(type) {
				case map[string]any:
					node = v[k]
				case []any:
					i, _ := strconv.Atoi(k)
					node = v[i]
				}
			}
			node.(map[string]any)[keys[len(keys)-1]] = c.Value
			data, err := json.Marshal(value)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := decodeSnapshot(data); err == nil {
				t.Fatal("invalid setting accepted")
			}
		})
	}
}
func TestReturnRouteAtomic(t *testing.T) {
	path, base := settingsFixture(t)
	req := SceneActionInput{BaseRevision: base.Revision, Action: "exit", Exit: &Exit{Name: "Ladder", Width: 1, Height: 1, Point: Point{9, 9}, Destination: Destination{"pump", "dock"}}, ReturnRoute: &ReturnRouteInput{Trigger: Point{2, 4}, EntranceID: "landing"}}
	if _, err := ApplySceneAction(path, "sluice", req); !errors.Is(err, ErrInvalidInput) {
		t.Fatal(err)
	}
	current, err := Load(path)
	if err != nil || current.Revision != base.Revision {
		t.Fatal("failed return route changed manifest", err)
	}
	req.ReturnRoute.Trigger = Point{1, 4}
	saved, err := ApplySceneAction(path, "sluice", req)
	if err != nil {
		t.Fatal(err)
	}
	reverse := saved.Project.Scenes[1].Exits[0]
	if reverse.Destination != (Destination{"sluice", "landing"}) {
		t.Fatalf("unexpected reverse route: %#v", reverse)
	}
	reverse.Facing = "right"
	edited, err := ApplySceneAction(path, "pump", SceneActionInput{BaseRevision: saved.Revision, Action: "exit", Exit: &reverse})
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(edited.Project.Scenes[0], saved.Project.Scenes[0]) {
		t.Fatal("editing reverse route changed forward route")
	}
}

func TestClearConnectionOverridesPreservesUnownedFields(t *testing.T) {
	raw := json.RawMessage(`{"entrances":[{"Facing":"left","velocity":"extension"}],"exits":[{"Facing":"right","VELOCITY":"carry"}]}`)
	raw, err := editConnection(raw, "entrances", Entrance{ID: "door", Name: "Door"}, 0, false, false)
	if err != nil {
		t.Fatal(err)
	}
	raw, err = editConnection(raw, "exits", Exit{ID: "gate", Name: "Gate"}, 0, false, false)
	if err != nil {
		t.Fatal(err)
	}
	var scene Scene
	if err := json.Unmarshal(raw, &scene); err != nil {
		t.Fatal(err)
	}
	if scene.Entrances[0].Facing != "" || scene.Exits[0].Facing != "" || scene.Exits[0].Velocity != "" || !strings.Contains(string(raw), `"velocity":"extension"`) {
		t.Fatalf("unexpected endpoint update: %s", raw)
	}
}

func TestLegacyWorldOptionsRoundTrip(t *testing.T) {
	for _, name := range []string{"forest-path", "lockkeepers-crossing"} {
		t.Run(name, func(t *testing.T) {
			data, err := os.ReadFile("../../tests/fixtures/" + name + "/project.json")
			if err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(t.TempDir(), "project.json")
			if err = os.WriteFile(path, data, 0600); err != nil {
				t.Fatal(err)
			}
			original, err := Open(OpenInput{Path: path})
			if err != nil {
				t.Fatal(err)
			}
			scene := original.Project.Scenes[0]
			_, err = ApplySceneAction(path, scene.ID, SceneActionInput{Action: "rename", BaseRevision: original.Revision, Name: "Reopened"})
			if err != nil {
				t.Fatal(err)
			}
			after, err := Open(OpenInput{Path: path})
			if err != nil {
				t.Fatal(err)
			}
			scene.Name = "Reopened"
			if after.Project.Settings != nil || !reflect.DeepEqual(scene, after.Project.Scenes[0]) {
				t.Fatal("legacy scene changed")
			}
		})
	}
}
