package mcpserver

import (
	"encoding/json"
	"path/filepath"
	"testing"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestActorReceiptMCP(t *testing.T) {
	root := t.TempDir()
	for _, key := range []string{"HOME", "LocalAppData", "XDG_CACHE_HOME"} {
		t.Setenv(key, root)
	}
	saved, err := project.Create(project.CreateInput{Name: "Actors", Path: filepath.Join(root, "actors")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := project.AddScene(saved.Path, project.AddSceneInput{Name: "Gate", Width: 8, Height: 8, BaseRevision: saved.Revision})
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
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
	call := func(name string, params map[string]any) project.SceneResult {
		t.Helper()
		params["path"] = saved.Path
		out, err := client.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: params})
		if err != nil || out.IsError {
			t.Fatalf("%s: %v %+v", name, err, out)
		}
		data, err := json.Marshal(out.StructuredContent)
		if err != nil {
			t.Fatal(err)
		}
		var result project.SceneResult
		if err := json.Unmarshal(data, &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	actor := project.Actor{ID: "courier", Name: "Courier", Sprite: "starter:courier", Width: 12, Height: 16}
	edit := map[string]any{"sceneId": room.SceneID, "action": "artwork", "baseRevision": room.Revision, "artwork": project.ArtworkEdit{Op: "edit-actors", HistoryWriteID: "create-courier", ActorChanges: []project.ActorChange{{Op: "insert", ActorID: actor.ID, Actor: &actor}}}}
	original := call("edit_scene", edit)
	if len(original.ActorReceipts) != 1 {
		t.Fatal(original)
	}
	for _, result := range []project.SceneResult{call("edit_scene", edit), call("open_project", map[string]any{})} {
		if len(result.ActorReceipts) != 1 || result.ActorReceipts[0].ID != original.ActorReceipts[0].ID || result.Revision != original.Revision {
			t.Fatal(result)
		}
	}
	request := map[string]any{"receiptId": original.ActorReceipts[0].ID, "sceneId": room.SceneID, "baseRevision": original.Revision}
	for _, retry := range []bool{false, true} {
		result := call("revert_actor_change", request)
		if len(result.ActorReceipts) != 2 || result.ActorReceipts[0].Reverts != original.ActorReceipts[0].ID || result.ActorReceipts[0].Origin != "MCP" || result.ActorHistoryReplayed != retry || len(result.Project.Scenes[0].Actors) != 0 {
			t.Fatal(result)
		}
	}
}
