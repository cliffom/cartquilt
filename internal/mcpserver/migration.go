package mcpserver

import (
	"context"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func addMigrationTools(server *mcp.Server, live *Live) {
	type gridInput struct {
		inspectSceneInput
		project.GridImportInput
	}
	addTool(server, &mcp.Tool{Name: "import_blockout_grid", Description: "Replace a room's blockout from a rectangular symbol grid and legend, preserving the scene type. Saves against the given revision."}, func(ctx context.Context, _ *mcp.CallToolRequest, in gridInput) (*mcp.CallToolResult, project.SceneResult, error) {
		return migrationWrite(ctx, live, in.OpenInput, func(path string) (project.SceneResult, error) {
			return project.ImportGrid(path, in.SceneID, in.GridImportInput)
		})
	})
	type batchInput struct {
		project.OpenInput
		project.SceneBatchInput
	}
	addTool(server, &mcp.Tool{Name: "create_scene_batch", Description: "Create rooms and optionally append entrances and exits to saved rooms via existingSceneConnections in one revision-checked save. Exits can target entrances added anywhere in the batch or already saved. Define each direction separately. Retry with the exact original request and revision.", Annotations: &mcp.ToolAnnotations{IdempotentHint: true}}, func(ctx context.Context, _ *mcp.CallToolRequest, in batchInput) (*mcp.CallToolResult, project.SceneResult, error) {
		return migrationWrite(ctx, live, in.OpenInput, func(path string) (project.SceneResult, error) {
			return project.CreateSceneBatch(path, in.SceneBatchInput)
		})
	})
	type layoutInput struct {
		project.OpenInput
		project.WorldLayoutInput
	}
	addTool(server, &mcp.Tool{Name: "arrange_world", Description: "Arrange selected cards or the entire World map in layout pixels. Unselected cards stay fixed."}, func(ctx context.Context, _ *mcp.CallToolRequest, in layoutInput) (*mcp.CallToolResult, project.SceneResult, error) {
		return migrationWrite(ctx, live, in.OpenInput, func(path string) (project.SceneResult, error) {
			return project.ArrangeWorld(path, in.WorldLayoutInput)
		})
	})
}

func migrationWrite(ctx context.Context, live *Live, input project.OpenInput, apply func(string) (project.SceneResult, error)) (*mcp.CallToolResult, project.SceneResult, error) {
	saved, err := project.Open(input)
	if err != nil {
		return nil, project.SceneResult{}, err
	}
	result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
		return apply(saved.Path)
	})
	return nil, result, err
}
