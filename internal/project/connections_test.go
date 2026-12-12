package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestSceneConnectionsSurviveRenameAndPreventDanglingExits(t *testing.T) {
	saved, err := Create(CreateInput{Name: "Two rooms", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	first, err := AddScene(saved.Path, AddSceneInput{BaseRevision: saved.Revision, Name: "Courtyard", Width: 20, Height: 18})
	if err != nil {
		t.Fatal(err)
	}
	second, err := AddScene(saved.Path, AddSceneInput{BaseRevision: first.Revision, Name: "Loom Yard", Width: 20, Height: 18})
	if err != nil {
		t.Fatal(err)
	}
	destination, err := ApplySceneAction(saved.Path, second.SceneID, SceneActionInput{
		BaseRevision: second.Revision, Action: "entrance", Entrance: &Entrance{Name: "West gate", Point: Point{X: 1, Y: 8}},
	})
	if err != nil {
		t.Fatal(err)
	}
	entry := destination.Project.Scenes[1].Entrances[0]
	exit := Exit{
		Name: "East gate", Point: Point{X: 19, Y: 8}, Width: 1, Height: 2,
		Destination: Destination{SceneID: second.SceneID, EntranceID: entry.ID},
	}
	outside := exit
	outside.Width = 2
	_, err = ApplySceneAction(saved.Path, first.SceneID, SceneActionInput{
		BaseRevision: destination.Revision, Action: "exit", Exit: &outside,
	})
	if err == nil {
		t.Fatal("expected an out-of-bounds trigger to fail")
	}
	linked, err := ApplySceneAction(saved.Path, first.SceneID, SceneActionInput{
		BaseRevision: destination.Revision, Action: "exit", Exit: &exit,
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, action := range []SceneActionInput{
		{Action: "entrance", Entrance: &Entrance{Name: "Overlapping entrance", Point: exit.Point}},
		{Action: "exit", Exit: &exit},
	} {
		action.BaseRevision = linked.Revision
		_, err := ApplySceneAction(saved.Path, first.SceneID, action)
		if !errors.Is(err, ErrInvalidInput) || !strings.Contains(err.Error(), "overlaps exit") {
			t.Fatalf("expected overlap error for %s: %v", action.Action, err)
		}
	}
	renamed, err := ApplySceneAction(saved.Path, second.SceneID, SceneActionInput{
		BaseRevision: linked.Revision, Action: "rename", Name: "Loom Workshop",
	})
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := Load(saved.Path)
	if err != nil || reopened.Project.Scenes[0].Exits[0].Destination != exit.Destination ||
		reopened.Project.Scenes[1].Name != "Loom Workshop" {
		t.Fatalf("reopened: %+v (%v)", reopened, err)
	}
	_, err = ApplySceneAction(saved.Path, second.SceneID, SceneActionInput{
		BaseRevision: renamed.Revision, Action: "remove-entrance", Entrance: &entry,
	})
	if err == nil || !strings.Contains(err.Error(), "East gate") {
		t.Fatalf("expected an actionable reference error: %v", err)
	}
	_, err = ApplySceneAction(saved.Path, second.SceneID, SceneActionInput{
		BaseRevision: renamed.Revision, Action: "delete",
	})
	if err == nil || !strings.Contains(err.Error(), "East gate") {
		t.Fatalf("expected the scene with an incoming exit to remain: %v", err)
	}
	unlinked, err := ApplySceneAction(saved.Path, first.SceneID, SceneActionInput{
		BaseRevision: renamed.Revision, Action: "remove-exit", Exit: &reopened.Project.Scenes[0].Exits[0],
	})
	if err != nil || len(unlinked.Project.Scenes[0].Exits) != 0 {
		t.Fatalf("remove exit: %+v (%v)", unlinked, err)
	}
}

func TestConnectionPairPreservesEndpointsFromEarlierScenesMember(t *testing.T) {
	path := filepath.Join(t.TempDir(), "cartquilt.json")
	const manifest = `{"version":1,"id":"rooms","name":"Rooms",
		"Scenes":[
			{"id":"west","name":"West","width":8,"height":6,"actors":[],"Exits":[
				{"id":"gate","name":"Gate","x":0,"y":0,"width":1,"height":1,"destination":{"sceneId":"east","entranceId":"landing"},"ordinal":9007199254740993}]},
			{"id":"east","name":"East","width":8,"height":6,"actors":[],"Entrances":[
				{"id":"landing","name":"Landing","x":0,"y":0,"credit":"maker"}]}],
		"scenes":[{"name":"West bank"},{}]}`
	if err := os.WriteFile(path, []byte(manifest), privateFileMode); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	input := ConnectionInput{BaseRevision: before.Revision, SourceSceneID: "west", DestinationSceneID: "east",
		ExitName: "Bridge", EntranceName: "Bridge landing", Trigger: TileArea{Point{2, 3}, 1, 2}, Arrival: Point{2, 3}}
	preview, err := PreviewConnection(before, input)
	if err != nil {
		t.Fatal(err)
	}
	applied, err := ApplyConnection(path, input)
	if err != nil {
		t.Fatal(err)
	}
	after, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	wantExits := append(slices.Clone(before.Project.Scenes[0].Exits), preview.Exit)
	wantEntrances := append(slices.Clone(before.Project.Scenes[1].Entrances), preview.Entrance)
	if len(wantExits) != 2 || !slices.Equal(after.Project.Scenes[0].Exits, wantExits) {
		t.Errorf("reopened exits = %+v, want %+v", after.Project.Scenes[0].Exits, wantExits)
	}
	if len(wantEntrances) != 2 || !slices.Equal(after.Project.Scenes[1].Entrances, wantEntrances) {
		t.Errorf("reopened entrances = %+v, want %+v", after.Project.Scenes[1].Entrances, wantEntrances)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var members map[string]json.RawMessage
	if err := json.Unmarshal(raw, &members); err != nil {
		t.Fatal(err)
	}
	for _, metadata := range []string{`"ordinal": 9007199254740993`, `"credit": "maker"`} {
		if !bytes.Contains(members["scenes"], []byte(metadata)) {
			t.Errorf("saved endpoint lost metadata %s", metadata)
		}
	}
	if retry, err := ApplyConnection(path, input); err != nil || retry != applied || retry.Revision != after.Revision {
		t.Fatalf("retry = %+v, %v; first apply = %+v", retry, err, applied)
	}
}

func TestConnectionWritesPreserveSavedAnnotationsAndAllowOverlapRepair(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	manifest := `{"version":1,"id":"world","name":"Old world","scenes":[{
		"id":"room","name":"Room","width":3,"height":3,"world":{"x":0,"y":0},"actors":[],
		"entrances":[{"id":"north","name":"North","x":0,"y":0,"note":"first"},
		{"id":"south","name":"South","x":0,"y":0,"note":"second"}]
	}]}`
	if err := os.WriteFile(path, []byte(manifest), 0600); err != nil {
		t.Fatal(err)
	}
	saved, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	point := saved.Project.Scenes[0].Entrances[0]
	point.Name = "North gate"
	rename, err := ApplySceneAction(path, "room", SceneActionInput{BaseRevision: saved.Revision, Action: "entrance", Entrance: &point})
	if err != nil {
		t.Fatal(err)
	}
	point.X = 1
	_, err = ApplySceneAction(path, "room", SceneActionInput{BaseRevision: rename.Revision, Action: "entrance", Entrance: &point})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var raw struct {
		Scenes []struct {
			Entrances []struct {
				Entrance
				Note string `json:"note"`
			} `json:"entrances"`
		} `json:"scenes"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		t.Fatal(err)
	}
	points := raw.Scenes[0].Entrances
	if len(points) != 2 || points[0].Entrance != point || points[0].Note != "first" || points[1].Note != "second" {
		t.Fatalf("unexpected saved entrances: %+v", points)
	}
}

func TestConnectionPairValidatesBeforeWritingEitherRoom(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	before := []byte(`{"version":1,"id":"rooms","name":"Rooms","scenes":[
		{"id":"west","name":"West","width":8,"height":6,"actors":[],"Exits":null,"custom":{"large":9007199254740993}},
		{"id":"east","name":"East","width":8,"height":6,"actors":[],"Entrances":[{"id":"other","name":"Other","x":0,"y":0,"custom":true}]}
	]}`)
	if err := os.WriteFile(path, before, 0600); err != nil {
		t.Fatal(err)
	}
	saved, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	valid := ConnectionInput{BaseRevision: saved.Revision, SourceSceneID: "west", DestinationSceneID: "east", ExitName: "Gate", EntranceName: "Landing", Trigger: TileArea{Point{4, 3}, 2, 1}, Arrival: Point{1, 1}}
	for _, tc := range []struct {
		name   string
		change func(*ConnectionInput)
		want   string
	}{
		{"missing source", func(c *ConnectionInput) { c.SourceSceneID = "lost" }, "source exit in scene \"lost\""},
		{"missing destination", func(c *ConnectionInput) { c.DestinationSceneID = "lost" }, "destination entrance in scene \"lost\""},
		{"same room", func(c *ConnectionInput) { c.DestinationSceneID = "west" }, "different scene"},
		{"exit outside", func(c *ConnectionInput) { c.Trigger.X = 7 }, "source exit in scene \"west\""},
		{"arrival outside", func(c *ConnectionInput) { c.Arrival.Y = 6 }, "destination entrance in scene \"east\""},
		{"occupied arrival", func(c *ConnectionInput) { c.Arrival = Point{} }, "overlaps entrance"},
		{"empty exit name", func(c *ConnectionInput) { c.ExitName = " " }, "invalid exit"},
		{"empty entrance name", func(c *ConnectionInput) { c.EntranceName = " " }, "invalid entrance"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := valid
			tc.change(&input)
			_, previewErr := PreviewConnection(saved, input)
			_, applyErr := ApplyConnection(path, input)
			for _, err := range []error{previewErr, applyErr} {
				if err == nil || !strings.Contains(err.Error(), tc.want) {
					t.Fatalf("want %q, got %v", tc.want, err)
				}
			}
			got, err := os.ReadFile(path)
			if err != nil || !bytes.Equal(got, before) {
				t.Fatalf("rejected connection changed manifest: %v", err)
			}
		})
	}
	preview, err := PreviewConnection(saved, valid)
	if err != nil {
		t.Fatal(err)
	}
	applied, err := ApplyConnection(path, valid)
	if err != nil {
		t.Fatal(err)
	}
	if applied.Revision == preview.Revision {
		t.Fatal("apply did not advance revision")
	}
	preview.Revision = applied.Revision
	if applied != preview {
		t.Fatalf("applied %+v, previewed %+v", applied, preview)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"large": 9007199254740993`, `"custom": true`, `"Exits": [`, `"Entrances": [`} {
		if !bytes.Contains(raw, []byte(want)) {
			t.Fatalf("lost existing field %s", want)
		}
	}
	// A lost response cannot authorize restoring an endpoint later moved by the editor.
	moved := applied.Entrance
	moved.X++
	edited, err := ApplySceneAction(path, "east", SceneActionInput{BaseRevision: applied.Revision, Action: "entrance", Entrance: &moved})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ApplyConnection(path, valid); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("retry after move: %v", err)
	}
	current, err := Load(path)
	if err != nil || current.Revision != edited.Revision {
		t.Fatalf("retry changed editor save: %v", err)
	}
}

func TestReturnRouteUsesReviewedEndpoints(t *testing.T) {
	for _, existing := range []bool{false, true} {
		path := filepath.Join(t.TempDir(), "project.json")
		data := []byte(`{"version":1,"id":"world","name":"World","scenes":[
 {"id":"a","name":"Room","width":8,"height":6,"actors":[],"entrances":[{"id":"old","name":"Old","x":0,"y":0}]},
 {"id":"b","name":"Room","width":8,"height":6,"actors":[]}
 ]}`)
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
		base, err := Load(path)
		if err != nil {
			t.Fatal(err)
		}
		input := ConnectionInput{BaseRevision: base.Revision, SourceSceneID: "a", DestinationSceneID: "b", ExitName: "Gate", EntranceName: "Arrival", Trigger: TileArea{Point{1, 2}, 2, 1}, Arrival: Point{3, 4}, EntranceFacing: "left", ExitFacing: "right", Velocity: "reset"}
		for _, bad := range []ReturnRouteInput{
			{Trigger: Point{3, 4}, EntranceID: "old"},
			{Trigger: Point{1, 1}, Arrival: Point{2, 2}},
			{Trigger: Point{1, 1}, EntranceID: "unknown"},
			{Trigger: Point{8, 0}, EntranceID: "old"},
		} {
			input.ReturnRoute = &bad
			_, previewErr := PreviewConnection(base, input)
			_, saveErr := ApplyConnection(path, input)
			if !errors.Is(previewErr, ErrInvalidInput) || !errors.Is(saveErr, ErrInvalidInput) {
				t.Fatalf("invalid return %+v: preview %v, save %v", bad, previewErr, saveErr)
			}
			if got, err := os.ReadFile(path); err != nil || !bytes.Equal(got, data) {
				t.Fatalf("partial write %s, %v", got, err)
			}
		}
		input.ReturnRoute = &ReturnRouteInput{Trigger: Point{2, 4}, Arrival: Point{4, 2}}
		if existing {
			input.ReturnRoute.EntranceID = "old"
		}
		preview, err := PreviewConnection(base, input)
		if err != nil {
			t.Fatal(err)
		}
		plan, saved, err := SaveConnection(path, input)
		if err != nil {
			t.Fatal(err)
		}
		if plan.Exit != preview.Exit || plan.Entrance != preview.Entrance || plan.ReturnRoute.Exit != preview.ReturnRoute.Exit || plan.ReturnRoute.Entrance != preview.ReturnRoute.Entrance || plan.ReturnRoute.Revision != saved.Revision {
			t.Fatalf("changed plan: %+v", plan)
		}
		if existing && len(saved.Project.Scenes[0].Entrances) != 1 {
			t.Fatal("duplicated return entrance")
		}
		retry, err := ApplyConnection(path, input)
		if err != nil || retry.Revision != saved.Revision {
			t.Fatalf("retry: %+v, %v", retry, err)
		}
		renamed, err := ApplySceneAction(path, "a", SceneActionInput{Action: "rename", BaseRevision: saved.Revision, Name: "New label"})
		if err != nil {
			t.Fatal(err)
		}
		renamed, err = ApplySceneAction(path, "b", SceneActionInput{Action: "rename", BaseRevision: renamed.Revision, Name: "Other label"})
		if err != nil {
			t.Fatal(err)
		}
		if retried, err := ApplyConnection(path, input); err != nil || retried.Revision != renamed.Revision {
			t.Fatalf("retry after rename: %v", err)
		}
		moved := plan.ReturnRoute.Entrance
		moved.Y++
		edited, err := ApplySceneAction(path, "a", SceneActionInput{Action: "entrance", BaseRevision: renamed.Revision, Entrance: &moved})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := ApplyConnection(path, input); !errors.Is(err, ErrStaleRevision) {
			t.Fatalf("retry after return move: %v", err)
		}
		now, err := Load(path)
		if err != nil || now.Revision != edited.Revision {
			t.Fatal("overwrote moved return")
		}
	}
}
