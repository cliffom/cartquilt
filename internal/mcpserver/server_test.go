package mcpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestCreateProjectMCP(t *testing.T) {
	ctx := context.Background()
	server, client := mcp.NewInMemoryTransports()
	session, err := New().Connect(ctx, server, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	conn, err := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil).Connect(ctx, client, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	path := filepath.Join(t.TempDir(), "mcp project")
	out, err := conn.CallTool(ctx, &mcp.CallToolParams{
		Name:      "create_project",
		Arguments: project.CreateInput{Name: "MCP Project", Path: path},
	})
	if err != nil || out.IsError {
		t.Fatalf("create_project: %+v %v", out, err)
	}
	saved, err := project.Load(filepath.Join(path, "cartquilt.json"))
	if err != nil || saved.Project.Name != "MCP Project" || len(saved.Project.Scenes) != 0 {
		t.Fatalf("reopen: %+v %v", saved, err)
	}

	opened, err := conn.CallTool(ctx, &mcp.CallToolParams{
		Name:      "open_project",
		Arguments: project.OpenInput{Path: path},
	})
	if err != nil || opened.IsError {
		t.Fatalf("open_project: %+v %v", opened, err)
	}
	if content, ok := opened.StructuredContent.(map[string]any); !ok || content["revision"] != saved.Revision {
		t.Fatalf("unexpected open_project result: %+v", opened.StructuredContent)
	}

	settings := settingsInput{OpenInput: project.OpenInput{Path: path}, SettingsInput: project.SettingsInput{BaseRevision: saved.Revision, Settings: &project.WorldSettings{Movement: "missing"}}}
	result, err := conn.CallTool(ctx, &mcp.CallToolParams{Name: "save_world_settings", Arguments: settings})
	if err != nil || !result.IsError {
		t.Fatalf("invalid movement reference: %+v %v", result, err)
	}
	settings.Settings = &project.WorldSettings{Velocity: "carry"}
	result, err = conn.CallTool(ctx, &mcp.CallToolParams{Name: "save_world_settings", Arguments: settings})
	if err != nil || result.IsError {
		t.Fatalf("save_world_settings: %+v %v", result, err)
	}
	stored, err := project.Open(settings.OpenInput)
	if err != nil || stored.Project.Settings.Velocity != "carry" || stored.Revision == saved.Revision {
		t.Fatalf("settings reopen: %+v %v", stored, err)
	}

	out, err = conn.CallTool(ctx, &mcp.CallToolParams{
		Name:      "create_project",
		Arguments: project.CreateInput{Name: "Existing", Path: path},
	})
	if err != nil || !out.IsError {
		t.Fatalf("existing project: %+v %v", out, err)
	}
}

func TestBlockoutMCPUsesSavedRevisions(t *testing.T) {
	ctx := context.Background()
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	server, err := New().Connect(ctx, serverTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	client, err := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil).Connect(ctx, clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	path := filepath.Join(t.TempDir(), "blockout")
	saved, err := project.Create(project.CreateInput{Name: "Blockout", Path: path})
	if err != nil {
		t.Fatal(err)
	}
	call := func(name string, arguments any) *mcp.CallToolResult {
		t.Helper()
		result, err := client.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: arguments})
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		return result
	}
	decode := func(result *mcp.CallToolResult, output any) {
		t.Helper()
		if result.IsError {
			t.Fatalf("unexpected tool error: %+v", result.Content)
		}
		data, err := json.Marshal(result.StructuredContent)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, output); err != nil {
			t.Fatal(err)
		}
	}
	readManifest := func() []byte {
		t.Helper()
		data, err := os.ReadFile(saved.Path)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}

	var created project.SceneResult
	decode(call("create_scene", createSceneInput{
		OpenInput:     project.OpenInput{Path: path},
		AddSceneInput: project.AddSceneInput{BaseRevision: saved.Revision, Name: "Loft", Width: 8, Height: 6},
	}), &created)
	area := &project.TileArea{Point: project.Point{X: 2, Y: 3}, Width: 1, Height: 1}
	label := "Ladder"
	note := project.BlockoutEdit{Op: "place", Kind: "note", Area: area, Label: &label}
	input := blockoutInput{
		OpenInput: project.OpenInput{Path: path},
		SceneID:   created.SceneID, BaseRevision: created.Revision,
		Edits: []project.BlockoutEdit{
			{Op: "paint", Kind: "one-way", Area: &project.TileArea{Point: project.Point{X: 1, Y: 3}, Width: 4, Height: 1}},
			note, note,
		},
	}
	before := readManifest()
	var preview, repeated project.BlockoutPreview
	decode(call("preview_blockout", input), &preview)
	decode(call("preview_blockout", input), &repeated)
	if preview.Revision != input.BaseRevision || preview.SceneID != input.SceneID || !reflect.DeepEqual(preview, repeated) {
		t.Fatalf("repeated previews at %s differ: %+v, %+v", input.BaseRevision, preview, repeated)
	}
	elements := preview.Blockout.Elements
	if len(elements) != 2 || elements[0].ID == "" || elements[1].ID == "" || elements[0].ID == elements[1].ID {
		t.Fatalf("identical placements need distinct IDs: %+v", elements)
	}

	other := input
	other.Edits = []project.BlockoutEdit{{Op: "profile", Profile: "platformer"}}
	var otherPreview project.BlockoutPreview
	decode(call("preview_blockout", other), &otherPreview)
	if !bytes.Equal(before, readManifest()) {
		t.Fatal("preview changed the manifest")
	}
	var applied project.SceneResult
	decode(call("apply_blockout", input), &applied)
	if !reflect.DeepEqual(applied.Project.Scenes[0].Blockout, &preview.Blockout) {
		t.Fatalf("apply differs from preview: %+v, %+v", applied, preview)
	}
	terrain := preview.Blockout.Terrain
	if len(terrain) != 1 || terrain[0].Kind != "one-way" || terrain[0].Width != 4 {
		t.Fatalf("unexpected terrain: %+v", terrain)
	}

	// Retry the original request as if the apply response was lost. A competing
	// proposal reviewed against the same revision must also leave the save intact.
	committed := readManifest()
	for _, stale := range []blockoutInput{input, other} {
		result := call("apply_blockout", stale)
		if !result.IsError || len(result.Content) == 0 {
			t.Fatalf("expected stale revision: %+v", result)
		}
		message, ok := result.Content[0].(*mcp.TextContent)
		if !ok || !strings.Contains(message.Text, project.ErrStaleRevision.Error()) {
			t.Fatalf("unexpected tool error: %+v", result.Content)
		}
	}
	var reopened project.Saved
	decode(call("open_project", input.OpenInput), &reopened)
	if !bytes.Equal(committed, readManifest()) || reopened.Revision != applied.Revision ||
		!reflect.DeepEqual(reopened.Project.Scenes[0].Blockout, &preview.Blockout) {
		t.Fatal("stale apply changed the reviewed markers or revision")
	}

	input.BaseRevision = reopened.Revision
	note.ID = elements[1].ID
	note.Area = &project.TileArea{Point: project.Point{X: 4, Y: 2}, Width: 1, Height: 1}
	note.Label = nil
	input.Edits = []project.BlockoutEdit{note}
	var updated project.SceneResult
	decode(call("apply_blockout", input), &updated)
	want := []project.BlockoutElement{elements[0], elements[1]}
	want[1].TileArea = *note.Area
	if got := updated.Project.Scenes[0].Blockout.Elements; !reflect.DeepEqual(got, want) {
		t.Fatalf("edit by previewed ID: got %+v, want %+v", got, want)
	}

	// A resolver cannot substitute a private editor draft or infer an ancestor.
	resolution := resolutionInput{inspectSceneInput: inspectSceneInput{OpenInput: input.OpenInput, SceneID: created.SceneID}, BlockoutResolutionInput: project.BlockoutResolutionInput{
		ProjectID: updated.Project.ID, BaseRevision: updated.Revision, Width: 8, Height: 6, Baseline: updated.Project.Scenes[0].Blockout}}
	beforeReview := readManifest()
	if result := call("resolve_blockout", resolution); !result.IsError {
		t.Fatal("missing draft accepted")
	}
	resolution.Draft = resolution.Baseline
	var comparison resolutionResult
	decode(call("resolve_blockout", resolution), &comparison)
	if comparison.Comparison == nil || comparison.Comparison.Revision != updated.Revision || len(comparison.Comparison.Conflicts) != 0 || !bytes.Equal(beforeReview, readManifest()) {
		t.Fatal("unexpected comparison or manifest change")
	}

}
