package mcpserver

import (
	"context"
	"encoding/base64"
	"fmt"

	"cartquilt/internal/project"
	"cartquilt/web"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type sceneEdit struct {
	inspectSceneInput
	project.SceneActionInput
}
type importInput struct {
	project.OpenInput
	BaseRevision string `json:"baseRevision"`
	ImportID     string `json:"importId"`
	Kind         string `json:"kind"`
	PNGName      string `json:"pngName"`
	PNG          string `json:"png" jsonschema:"Base64 encoded PNG file"`
	Manifest     string `json:"manifest,omitempty" jsonschema:"Base64 encoded atlas JSON"`
}
type exportInput struct {
	inspectSceneInput
	BaseRevision string `json:"baseRevision"`
	Format       string `json:"format" jsonschema:"tiled or gbdk"`
}
type archive struct {
	Revision string `json:"revision"`
	ZIP      string `json:"zip" jsonschema:"Base64 encoded ZIP archive"`
}
type assets struct {
	Assets   []project.ArtworkAsset `json:"assets"`
	Revision string                 `json:"revision"`
}

func addAuthoringTools(server *mcp.Server, live *Live) {
	addTool(server, &mcp.Tool{Name: "edit_scene", Description: "Apply an editor scene action: rename, color, position, duplicate, delete, resize, entrance, exit, remove-entrance, remove-exit, or artwork. Artwork supports layer, tile, sprite, actor and footprint edits."}, func(_ context.Context, _ *mcp.CallToolRequest, in sceneEdit) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		if in.Action == "blockout" {
			return nil, project.SceneResult{}, fmt.Errorf("use preview_blockout to review blockout edits")
		}
		if live != nil && in.Action == "exit" {
			return nil, project.SceneResult{}, fmt.Errorf("use preview_exit and review_proposal to save a live exit")
		}
		result, err := project.ApplySceneAction(saved.Path, in.SceneID, in.SceneActionInput)
		live.changed(saved.Path, err)
		return nil, result, err
	})
	if live != nil {
		type exitInput struct {
			inspectSceneInput
			BaseRevision string                    `json:"baseRevision"`
			Exit         project.Exit              `json:"exit"`
			ReturnRoute  *project.ReturnRouteInput `json:"returnRoute,omitempty"`
		}
		type exitReview struct {
			project.ExitPreview
			ProposalID string `json:"proposalId"`
		}
		addTool(server, &mcp.Tool{Name: "preview_exit", Description: "Review a new or edited exit to an existing entrance, including an optional return route. Accept the displayed proposal with review_proposal."}, func(_ context.Context, _ *mcp.CallToolRequest, in exitInput) (*mcp.CallToolResult, exitReview, error) {
			saved, err := project.Open(in.OpenInput)
			if err != nil {
				return nil, exitReview{}, err
			}
			preview, apply, err := project.PrepareExit(saved.Path, in.SceneID, project.SceneActionInput{Action: "exit", BaseRevision: in.BaseRevision, Exit: &in.Exit, ReturnRoute: in.ReturnRoute})
			if err != nil {
				return nil, exitReview{}, err
			}
			return nil, exitReview{preview, live.preview(saved.Path, "Connection", preview.Revision, preview, apply)}, nil
		})
	}
	addTool(server, &mcp.Tool{Name: "import_artwork", Description: "Import a tile sheet, sprite, or GBC atlas using the editor's PNG importer and stable import ID."}, func(_ context.Context, _ *mcp.CallToolRequest, in importInput) (*mcp.CallToolResult, project.Snapshot, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, project.Snapshot{}, err
		}
		png, err := base64.StdEncoding.DecodeString(in.PNG)
		if err != nil {
			return nil, project.Snapshot{}, fmt.Errorf("invalid base64 PNG: %w", err)
		}
		manifest, err := base64.StdEncoding.DecodeString(in.Manifest)
		if err != nil {
			return nil, project.Snapshot{}, fmt.Errorf("invalid base64 atlas: %w", err)
		}
		result, err := project.ImportArtwork(saved.Path, project.ImportArtworkInput{BaseRevision: in.BaseRevision, ImportID: in.ImportID, Kind: in.Kind, PNGName: in.PNGName, PNG: png, Manifest: manifest})
		live.changed(saved.Path, err)
		return nil, result, err
	})
	addTool(server, &mcp.Tool{Name: "list_artwork", Description: "List available artwork including starter, loose files and imported assets.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(_ context.Context, _ *mcp.CallToolRequest, in project.OpenInput) (*mcp.CallToolResult, assets, error) {
		saved, err := project.Open(in)
		if err != nil {
			return nil, assets{}, err
		}
		items, err := project.ListSavedArtworkAssets(saved)
		return nil, assets{items, saved.Revision}, err
	})
	addTool(server, &mcp.Tool{Name: "export_scene", Description: "Export the selected saved revision as a Tiled or GBDK ZIP archive.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(_ context.Context, _ *mcp.CallToolRequest, in exportInput) (*mcp.CallToolResult, archive, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, archive{}, err
		}
		if saved.Revision != in.BaseRevision {
			return nil, archive{}, project.ErrStaleRevision
		}
		files, err := web.StarterFiles()
		if err != nil {
			return nil, archive{}, err
		}
		data, err := project.ExportSavedScene(saved, in.SceneID, in.Format, files)
		return nil, archive{saved.Revision, base64.StdEncoding.EncodeToString(data)}, err
	})
}

type restoreInput struct {
	inspectSceneInput
	BaseRevision      string               `json:"baseRevision"`
	Blockout          *project.Blockout    `json:"blockout,omitempty"`
	Layers            *[]project.TileLayer `json:"layers,omitempty"`
	Actor             *project.ArtworkEdit `json:"actor,omitempty"`
	AdvanceRevision   bool                 `json:"advanceRevision,omitempty"`
	CancelPendingRedo bool                 `json:"cancelPendingRedo,omitempty"`
}

type blockoutRestoreInput struct {
	inspectSceneInput
	project.RestoreBlockoutInput
}

func addRestoreTool(server *mcp.Server, live *Live) {
	if live != nil {
		addTool(server, &mcp.Tool{Name: "preview_blockout_restore", Description: "Review a complete replacement blockout in the desktop app. Accept with review_proposal."}, func(_ context.Context, _ *mcp.CallToolRequest, in blockoutRestoreInput) (*mcp.CallToolResult, blockoutReview, error) {
			saved, err := project.Open(in.OpenInput)
			if err != nil {
				return nil, blockoutReview{}, err
			}
			candidate, err := project.PreviewBlockoutRestore(saved, in.SceneID, in.RestoreBlockoutInput)
			if err != nil {
				return nil, blockoutReview{}, err
			}
			id := live.preview(saved.Path, "Blockout", saved.Revision, candidate, func() (string, error) {
				result, err := project.RestoreBlockout(saved.Path, in.SceneID, in.RestoreBlockoutInput)
				return result.Revision, err
			})
			return nil, blockoutReview{candidate, id}, nil
		})
	}
	addTool(server, &mcp.Tool{Name: "restore_scene_layer", Description: "Save or restore a complete reviewed blockout, tile layer stack, or removed actor using the editor's revision-checked draft and history transactions."}, func(_ context.Context, _ *mcp.CallToolRequest, in restoreInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		var result project.SceneResult
		if in.Blockout != nil {
			if live != nil {
				return nil, result, fmt.Errorf("use preview_blockout_restore and review_proposal in live mode")
			}
			if in.Actor != nil || in.Layers != nil || in.CancelPendingRedo {
				return nil, result, fmt.Errorf("supply only one scene layer")
			}
			result, err = project.RestoreBlockout(saved.Path, in.SceneID, project.RestoreBlockoutInput{Blockout: in.Blockout, BaseRevision: in.BaseRevision, AdvanceRevision: in.AdvanceRevision})
		} else {
			input := project.RestoreArtworkInput{BaseRevision: in.BaseRevision, Actor: in.Actor, AdvanceRevision: in.AdvanceRevision, CancelPendingRedo: in.CancelPendingRedo}
			if in.Layers != nil {
				input.Layers = *in.Layers
			}
			result, err = project.RestoreArtwork(saved.Path, in.SceneID, input)
		}
		live.changed(saved.Path, err)
		return nil, result, err
	})
}
