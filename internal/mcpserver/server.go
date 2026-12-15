package mcpserver

import (
	"context"
	"encoding/json"
	"reflect"

	"cartquilt/internal/project"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// The project keeps the original atlas JSON so unknown metadata survives a save.
// Its wire representation is JSON, whereas reflection sees a slice of bytes.
func addTool[In, Out any](server *mcp.Server, tool *mcp.Tool, handler mcp.ToolHandlerFor[In, Out]) {
	schema, err := jsonschema.For[Out](&jsonschema.ForOptions{TypeSchemas: map[reflect.Type]*jsonschema.Schema{reflect.TypeFor[json.RawMessage](): {}}})
	if err != nil {
		panic(err)
	}
	tool.OutputSchema = schema
	mcp.AddTool(server, tool, handler)
}

type createSceneInput struct {
	project.OpenInput
	project.AddSceneInput
}

type blockoutInput struct {
	project.OpenInput
	SceneID      string                 `json:"sceneId" jsonschema:"Stable ID of the scene returned by open_project or create_scene"`
	BaseRevision string                 `json:"baseRevision" jsonschema:"Project revision returned by open_project or the previous save"`
	Edits        []project.BlockoutEdit `json:"edits" jsonschema:"Ordered blockout edits applied together."`
}

type blockoutReview struct {
	project.BlockoutPreview
	ProposalID string `json:"proposalId,omitempty"`
}
type connectionReview struct {
	project.ExitPreview
	ProposalID string `json:"proposalId,omitempty"`
}

type settingsInput struct {
	project.OpenInput
	project.SettingsInput
}

// Tagged desktop and plugin builds set this to their shared release version.
var version = "0.14.0"

func New() *mcp.Server {
	return NewWithLive(nil)
}

func NewWithLive(live *Live) *mcp.Server {
	name := "cartquilt"
	instructions := "Headless Cartquilt session. Inspect the latest scene before every edit. Save requested edits directly. Use preview tools for explicit preview requests."
	if live != nil {
		name = "cartquilt-live"
		instructions = "Live Cartquilt desktop session. Creating or opening a project shows it in the app. Inspect the latest scene before every edit. Save requested changes directly. For explicit previews, blockout proposals open on the scene canvas. Wait for the user to accept, revise or dismiss in chat before calling review_proposal with the displayed proposal ID."
	}
	server := mcp.NewServer(&mcp.Implementation{Name: name, Version: version}, &mcp.ServerOptions{Instructions: instructions})
	addTool(server, &mcp.Tool{
		Name:        "create_project",
		Description: "Create an empty Cartquilt project in the chosen local folder. Returns the saved cartquilt.json path and revision.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(bool)},
	}, func(_ context.Context, _ *mcp.CallToolRequest, input project.CreateInput) (*mcp.CallToolResult, project.Saved, error) {
		project, err := project.Create(input)
		live.opened(project, err)
		return nil, project, err
	})
	addTool(server, &mcp.Tool{
		Name: "create_scene", Description: "Create a blank scene in a saved Cartquilt project using its current revision. Returns the scene ID and new revision.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(bool)},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input createSceneInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) { return project.AddScene(saved.Path, input.AddSceneInput) })
		return nil, result, err
	})
	addTool(server, &mcp.Tool{
		Name: "preview_blockout", Description: "Validate and preview an ordered batch of blockout edits against a saved scene revision. Returns candidate terrain and elements without writing. Applying the same edits at the same revision preserves the previewed element IDs. Terrain: walkable, blocked, one-way, water, pit, hazard, climb. Elements: enemy, patrol, flying-approach, reward, discoverable, detour, player-spawn, checkpoint, boss-entrance, boss-arena, stage-exit, section, note, camera.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *mcp.CallToolRequest, input blockoutInput) (*mcp.CallToolResult, blockoutReview, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, blockoutReview{}, err
		}
		preview, err := project.PreviewBlockout(saved.Path, input.SceneID, input.BaseRevision, input.Edits)
		review := blockoutReview{BlockoutPreview: preview}
		if err == nil {
			review.ProposalID = live.preview(saved.Path, "Blockout", input.BaseRevision, preview, func() (string, error) {
				saved, err := project.ApplySceneAction(saved.Path, input.SceneID, project.SceneActionInput{BaseRevision: input.BaseRevision, Action: "blockout", Blockout: input.Edits})
				return saved.Revision, err
			})
		}
		return nil, review, err
	})
	addBlockoutResolutionTool(server, live)
	addTool(server, &mcp.Tool{
		Name: "apply_blockout", Description: "Save an ordered blockout edit batch atomically against the current project revision. Uses the same terrain, elements, and validation as the editor and preview_blockout.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input blockoutInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
			return project.ApplySceneAction(saved.Path, input.SceneID, project.SceneActionInput{BaseRevision: input.BaseRevision, Action: "blockout", Blockout: input.Edits})
		})
		return nil, result, err
	})
	addTool(server, &mcp.Tool{
		Name:        "open_project",
		Description: "Read the saved snapshot of a Cartquilt project from an explicitly chosen local folder or JSON file. Returns its project ID and revision so you can identify it across sessions.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *mcp.CallToolRequest, input project.OpenInput) (*mcp.CallToolResult, project.Saved, error) {
		saved, err := project.Open(input)
		if err == nil {
			saved.Snapshot = project.WithActorReceipts(saved.Path, saved.Snapshot)
		}
		live.opened(saved, err)
		return nil, saved, err
	})

	addTool(server, &mcp.Tool{Name: "save_world_settings", Description: "Save World settings and/or scene options atomically against the reviewed project revision."}, func(ctx context.Context, _ *mcp.CallToolRequest, input settingsInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) { return project.SaveSettings(saved.Path, input.SettingsInput) })
		return nil, result, err
	})
	if live != nil {
		live.addReviewTool(server)
		live.addDesktopTools(server)
	}
	addConnectionTools(server, live)
	addAuthoringTools(server, live)
	addMigrationTools(server, live)
	addRestoreTool(server, live)
	addRuntimeTools(server, live)
	return server
}

type inspectSceneInput struct {
	project.OpenInput
	SceneID string `json:"sceneId"`
}

type connectionInput struct {
	project.OpenInput
	project.ConnectionInput
}

func addConnectionTools(server *mcp.Server, live *Live) {
	type inspectionInput struct {
		inspectSceneInput
		IncludeCollision bool `json:"includeCollision,omitempty" jsonschema:"Include effective Play collision as rows of tile symbols."`
	}
	type inspectionResult struct {
		project.SceneInspection
		CollisionGrid []string `json:"collisionGrid,omitempty" jsonschema:"Rows from top to bottom, one character per tile from left to right: . open, # blocked, = platformer landing only."`
	}
	addTool(server, &mcp.Tool{
		Name: "inspect_scene", Description: "Read a saved scene by stable ID, its project revision, and incoming exits. Blockout elements include stable IDs, kinds, optional labels, and tile bounds for locating all markers and guides at a tile. Set includeCollision to true for the effective Play collision grid. Each string is one row from the top, starting at tile (0,0). Left to right: . open, # blocked, = platformer landing only. Logo scenes have no Play collision grid.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input inspectionInput) (*mcp.CallToolResult, inspectionResult, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, inspectionResult{}, err
		}
		result, err := project.InspectScene(saved.Snapshot, input.SceneID)
		out := inspectionResult{SceneInspection: result}
		if err == nil && input.IncludeCollision {
			var grid struct {
				Rows []string `json:"rows"`
			}
			err = runRuntime(ctx, saved.Snapshot, runtimeOptions{runtimeInput: runtimeInput{SceneID: input.SceneID}, Operation: "collision"}, &grid)
			out.CollisionGrid = grid.Rows
		}
		return nil, out, err
	})
	addTool(server, &mcp.Tool{
		Name: "preview_connection", Description: "Preview a new exit and entrance across saved rooms, optionally with a returnRoute. Coordinates are tiles. Returns all stable endpoint IDs. Revise or discard without writing.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *mcp.CallToolRequest, input connectionInput) (*mcp.CallToolResult, connectionReview, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, connectionReview{}, err
		}
		result, err := project.PreviewConnection(saved.Snapshot, input.ConnectionInput)
		review := connectionReview{ExitPreview: result}
		if err == nil {
			review.ProposalID = live.preview(saved.Path, "Connection", input.BaseRevision, result, func() (string, error) {
				saved, err := project.ApplyConnection(saved.Path, input.ConnectionInput)
				return saved.Revision, err
			})
		}
		return nil, review, err
	})
	addTool(server, &mcp.Tool{
		Name: "apply_connection", Description: "Save both endpoints and any returnRoute in one write against the inspected revision. An exact retry requires all endpoints to match.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(bool), IdempotentHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input connectionInput) (*mcp.CallToolResult, project.ExitPreview, error) {
		saved, err := project.Open(input.OpenInput)
		if err != nil {
			return nil, project.ExitPreview{}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.ExitPreview, error) {
			return project.ApplyConnection(saved.Path, input.ConnectionInput)
		})
		return nil, result, err
	})
}
