package mcpserver

import (
	"context"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type resolutionInput struct {
	inspectSceneInput
	project.BlockoutResolutionInput
	Commit bool `json:"commit,omitempty"`
}

type resolutionResult struct {
	Comparison *project.BlockoutComparison `json:"comparison,omitempty"`
	Saved      *project.BlockoutPreview    `json:"saved,omitempty"`
}

func addBlockoutResolutionTool(server *mcp.Server, live *Live) {
	addTool(server, &mcp.Tool{Name: "resolve_blockout", Description: "Compare your own baseline and draft Blockout against the current saved baseRevision. Supply projectId, sceneId, width, height, and original layerIds in order, entrances and exits where present. Only terrain paints are supported. Read comparison.conflicts first. Repeat with commit true and choices [{x,y,side}] for every disputed tile. Never reads an editor draft. Reinspect after a stale or interrupted save."}, func(ctx context.Context, _ *mcp.CallToolRequest, in resolutionInput) (*mcp.CallToolResult, resolutionResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, resolutionResult{}, err
		}
		if !in.Commit {
			review, err := project.CompareBlockout(saved.Snapshot, in.SceneID, in.BlockoutResolutionInput)
			return nil, resolutionResult{Comparison: &review}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
			return project.ResolveBlockout(saved.Path, in.SceneID, in.BlockoutResolutionInput)
		})
		if err != nil {
			return nil, resolutionResult{}, err
		}
		for _, scene := range result.Project.Scenes {
			if scene.ID == in.SceneID {
				return nil, resolutionResult{Saved: &project.BlockoutPreview{Revision: result.Revision, SceneID: in.SceneID, Blockout: *scene.Blockout}}, nil
			}
		}
		return nil, resolutionResult{}, project.ErrSceneNotFound
	})
}
