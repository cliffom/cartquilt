package mcpserver

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"

	"cartquilt/internal/project"
	"cartquilt/web"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type sceneEdit struct {
	inspectSceneInput
	project.SceneActionInput
	Entrance *entranceEdit `json:"entrance,omitempty"`
}

type entranceEdit struct {
	ID     string `json:"id,omitempty" jsonschema:"Omit or use an empty string to create an entrance. Supply a saved entrance ID to update it."`
	Name   string `json:"name"`
	Facing string `json:"facing,omitempty"`
	project.Point
}

type sceneEditResult struct {
	project.SceneResult
	EntranceID string `json:"entranceId,omitempty" jsonschema:"Stable ID of the entrance created or updated by the entrance action."`
}
type importInput struct {
	project.OpenInput
	BaseRevision string `json:"baseRevision"`
	ImportID     string `json:"importId"`
	Kind         string `json:"kind"`
	PNGName      string `json:"pngName"`
	PNG          string `json:"png" jsonschema:"Base64 encoded PNG file"`
	Manifest     string `json:"manifest,omitempty" jsonschema:"Base64 encoded GBC atlas JSON or Tiled TSJ or TSX"`
	ManifestName string `json:"manifestName,omitempty" jsonschema:"Tiled definition filename ending in .tsj or .tsx"`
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
type deleteImportInput struct {
	project.OpenInput
	project.DeleteArtworkImportInput
}

type deleteImportResult struct {
	PackID   string                 `json:"packId"`
	Revision string                 `json:"revision,omitempty"`
	Code     string                 `json:"code,omitempty"`
	UsedBy   []project.ArtworkUsage `json:"usedBy,omitempty"`
}

type randomArtworkPreviewInput struct {
	inspectSceneInput
	BaseRevision string                     `json:"baseRevision"`
	LayerID      string                     `json:"layerId"`
	Positions    []project.Point            `json:"positions" jsonschema:"Non-overlapping top-left positions in 8×8 scene cells."`
	Random       project.RandomArtworkBrush `json:"random"`
}

type randomArtworkPreview struct {
	Layer        project.TileLayer `json:"layer"`
	BaseRevision string            `json:"baseRevision"`
}

type terrainPreviewInput struct {
	inspectSceneInput
	BaseRevision string                `json:"baseRevision"`
	LayerID      string                `json:"layerId"`
	Terrain      project.TerrainStroke `json:"terrain"`
}

type terrainReview struct {
	project.TerrainPreview
	ProposalID string `json:"proposalId,omitempty"`
}

type terrainCandidate struct {
	SceneID string `json:"sceneId"`
	project.TerrainReview
}

type artworkListInput struct {
	project.OpenInput
	project.ArtworkAssetFilter
}

type assets struct {
	Imports  []project.ArtworkImportSummary `json:"imports"`
	Assets   []project.ArtworkAsset         `json:"assets"`
	Revision string                         `json:"revision"`
}

func addAuthoringTools(server *mcp.Server, live *Live) {
	addTool(server, &mcp.Tool{Name: "edit_scene", Description: `Apply an editor scene action: rename, color, position, duplicate, delete, resize, entrance, exit, remove-entrance, remove-exit, or artwork. Artwork supports layer, tile, sprite, actor and footprint edits. For paint or erase, pass either area or positions (stroke centers in scene cells). With positions, brushSize is 1, 3, or 5 tiles and defaults to 1. Footprints clip to the scene and overlap is counted once. Use artwork.op paint-stamp with layerId, tile (the Tiled stamp artwork ID from list_artwork), and position to apply one complete stamp. Use positions instead of position to apply several non-overlapping stamp origins in one atomic edit. Origins use top-left scene cells. Use artwork.op move-tiles with layerId, area (x, y, width, height) and position (destination top-left). A complete terrain stamp keeps its placement when moved to an aligned origin (even x and y for 16×16). Moving only part of a stamp or dropping it off the terrain grid removes its placement. Use artwork.op paint-terrain with layerId and the terrain object from preview_terrain to apply the entire stroke or fill atomically. Reuse the preview baseRevision.
Use artwork.op paint-random with layerId, positions and random.choices to paint an entire weighted artwork stroke. Reuse the inputs and saved revision from preview_random_artwork.
Use artwork.op edit-actors with actorChanges to move, remove or paste several sprites in one revision. Each actorId may appear once. Move takes an absolute top-left position in whole scene pixels. For a group offset, add the same signed delta to each origin. Keep every image inside the room. For a new placement, insert at the final position. Insert takes actor with matching fresh ID, name, sprite, pixel x/y, width and height, and optional footprint. New placements use the sprite image dimensions. Set preserveSize on an insert to keep the display size of a copied actor. Omit index to append a new actor. A restore returned for undo preserves the saved actor record and may take a new position. Inserts and restores both require an available sprite image. Use inspect_scene to read actors before copying. The returned actorBatchUndo can be submitted as actorChanges to reverse the edit against the returned revision. Use a stable historyWriteId to safely retry an unconfirmed write. Inspect actorReceipts for the validated differences. Use revert_actor_change with the receipt ID and current revision for guarded reversal.
To create an entrance, omit entrance.id or pass an empty string. The response includes entranceId. Supply an existing entrance.id to update it.
Example (substitute the saved path, scene ID and revision, and choose an empty tile):
{"path":"/path/to/project.json","sceneId":"hub","baseRevision":"CURRENT_REVISION","action":"entrance","entrance":{"name":"Hut return","x":5,"y":6,"facing":"down"}}`}, func(ctx context.Context, _ *mcp.CallToolRequest, in sceneEdit) (*mcp.CallToolResult, sceneEditResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, sceneEditResult{}, err
		}
		if in.Action == "blockout" {
			return nil, sceneEditResult{}, fmt.Errorf("use apply_blockout to save or preview_blockout to preview")
		}
		if entrance := in.Entrance; entrance != nil {
			in.SceneActionInput.Entrance = &project.Entrance{ID: entrance.ID, Name: entrance.Name, Facing: entrance.Facing, Point: entrance.Point}
		}

		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
			return project.ApplyAgentSceneAction(saved.Path, in.SceneID, in.SceneActionInput, live != nil)
		})
		out := sceneEditResult{SceneResult: result}
		if err == nil && in.Action == "entrance" {
			out.EntranceID = in.Entrance.ID
			if out.EntranceID == "" {
				for _, scene := range result.Project.Scenes {
					if scene.ID == in.SceneID {
						// Creation appends to the saved array in the shared transaction.
						out.EntranceID = scene.Entrances[len(scene.Entrances)-1].ID
						break
					}
				}
			}
		}
		return nil, out, err
	})
	type revertActorInput struct {
		project.OpenInput
		project.RevertActorInput
	}
	addTool(server, &mcp.Tool{Name: "revert_actor_change", Description: "Reverse a supported saved sprite batch by receiptId and sceneId from actorReceipts. Inspect open_project first and supply its current baseRevision. Retry an interrupted request with identical arguments."}, func(ctx context.Context, _ *mcp.CallToolRequest, in revertActorInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
			return project.RevertActorChange(saved.Path, in.RevertActorInput, project.AgentOrigin(live != nil))
		})
		return nil, result, err
	})
	type tilesetInput struct {
		project.OpenInput
		BaseRevision string `json:"baseRevision"`
		PackID       string `json:"packId"`
		PNG          string `json:"png" jsonschema:"Base64 encoded replacement PNG with the original sheet dimensions"`
		Manifest     string `json:"manifest,omitempty" jsonschema:"Base64 original Tiled TSJ or TSX definition for a legacy import"`
		ManifestName string `json:"manifestName,omitempty" jsonschema:"Original definition filename ending in .tsj or .tsx"`
		ReviewToken  string `json:"reviewToken,omitempty" jsonschema:"Headless only. Echo the token returned by preview with the same revision, PNG and optional definition to apply"`
	}
	type tilesetReview struct {
		project.TilesetUpdate
		ProposalID      string `json:"proposalId,omitempty"`
		AppliedRevision string `json:"appliedRevision,omitempty"`
		ReviewToken     string `json:"reviewToken,omitempty"`
	}
	addTool(server, &mcp.Tool{Name: "preview_tileset_update", Description: "Review changed source tiles and affected scenes for an imported PNG grid or Tiled sheet. In Live MCP, accept or dismiss with review_proposal. In headless MCP, repeat the request with the returned reviewToken to apply. Pack and tile IDs stay stable."}, func(_ context.Context, _ *mcp.CallToolRequest, in tilesetInput) (*mcp.CallToolResult, tilesetReview, error) {
		if live != nil && in.ReviewToken != "" {
			return nil, tilesetReview{}, errDesktopReview
		}
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, tilesetReview{}, err
		}
		if base64.StdEncoding.DecodedLen(len(in.PNG)) > 24*1024*1024+2 {
			return nil, tilesetReview{}, fmt.Errorf("replacement PNG exceeds 24 MiB")
		}
		png, err := base64.StdEncoding.DecodeString(in.PNG)
		if err != nil {
			return nil, tilesetReview{}, fmt.Errorf("invalid base64 PNG: %w", err)
		}
		var definition *project.TilesetDefinition
		if in.Manifest != "" || in.ManifestName != "" {
			if base64.StdEncoding.DecodedLen(len(in.Manifest))+len(png) > 24*1024*1024+2 {
				return nil, tilesetReview{}, fmt.Errorf("replacement and Tiled definition exceed 24 MiB")
			}
			data, err := base64.StdEncoding.DecodeString(in.Manifest)
			if err != nil {
				return nil, tilesetReview{}, fmt.Errorf("invalid base64 Tiled definition: %w", err)
			}
			definition = &project.TilesetDefinition{Name: in.ManifestName, Data: data}
		}
		review, apply, err := project.PrepareTilesetUpdate(saved.Path, in.BaseRevision, in.PackID, png, definition)
		if err != nil {
			return nil, tilesetReview{}, err
		}
		result := tilesetReview{TilesetUpdate: review}
		if live == nil {
			definitionDigest := sha256.Sum256([]byte(in.ManifestName + "\x00" + in.Manifest))
			token := sha256.Sum256(fmt.Appendf(nil, "%s/%s/%s/%x", review.Revision, review.PackID, review.Source, definitionDigest))
			result.ReviewToken = fmt.Sprintf("%x", token)
		}
		if in.ReviewToken != "" {
			if in.ReviewToken != result.ReviewToken {
				return nil, tilesetReview{}, fmt.Errorf("replacement or definition differs from the reviewed update")
			}
			next, err := apply()
			result.AppliedRevision = next.Revision
			return nil, result, err
		}
		if live != nil && (len(review.Changes) != 0 || review.SourceOnly) {
			result.ProposalID = live.preview(saved.Path, "Tileset", review.Revision, review, func() (string, error) {
				next, err := apply()
				return next.Revision, err
			})
		}
		return nil, result, nil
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
	addTool(server, &mcp.Tool{Name: "import_artwork", Description: "Import a PNG tile sheet, sprite, GBC atlas, or single-sheet Tiled tileset with a stable import ID."}, func(ctx context.Context, _ *mcp.CallToolRequest, in importInput) (*mcp.CallToolResult, project.Snapshot, error) {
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
			return nil, project.Snapshot{}, fmt.Errorf("invalid base64 artwork definition: %w", err)
		}
		result, err := liveWrite(ctx, live, saved.Path, func() (project.Snapshot, error) {
			return project.ImportArtwork(saved.Path, project.ImportArtworkInput{BaseRevision: in.BaseRevision, ImportID: in.ImportID, Kind: in.Kind, PNGName: in.PNGName, PNG: png, Manifest: manifest, ManifestName: in.ManifestName})
		})
		return nil, result, err
	})
	addTool(server, &mcp.Tool{
		Name:        "preview_random_artwork",
		Description: "Preview a weighted artwork stroke on a visible, unlocked saved layer. Pass random.choices with ordered, distinct tile or Tiled stamp IDs from list_artwork. All choices need the same footprint. Weights are relative integers from 0 to 1000, defaulting to 1; zero excludes a choice. Pass non-overlapping top-left positions in 8×8 scene cells with no partial stamps. Returns the proposed layer without writing it. Apply using edit_scene with artwork.op paint-random and the same baseRevision, layerId, positions and random.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *mcp.CallToolRequest, in randomArtworkPreviewInput) (*mcp.CallToolResult, randomArtworkPreview, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, randomArtworkPreview{}, err
		}
		layer, err := project.PreviewRandomArtwork(saved, in.SceneID, in.BaseRevision, in.LayerID, in.Positions, in.Random)
		return nil, randomArtworkPreview{Layer: layer, BaseRevision: saved.Revision}, err
	})
	terrainTool := &mcp.Tool{Name: "preview_terrain", Description: "Preview terrain paint or erase on a visible, unlocked saved artwork layer. Supply exactly one of terrain.cells for freehand, terrain.area for a rectangle, terrain.fill (seed and optional bounds) for a contiguous fill, or terrain.selection for fill selection. All use 8×8 scene coordinates. With cells, optional terrain.brushSize is 1, 3, or 5 terrain stamps across and defaults to 1. Footprints clip to complete stamps at the scene edge. A center on a partial stamp rejects the stroke. Fills include complete aligned terrain stamps inside their bounds and treat unrelated artwork as a boundary. Contiguous fill follows the seed’s empty or recognized terrain region through shared sides. Use color 0 to erase recognized terrain. Find setId and color indexes in list_artwork. Returns the proposed layer, including neighboring variants, and a changed flag. Weighted exact matches are deterministic at each scene coordinate. In Live MCP, review on the scene canvas and accept or dismiss using review_proposal. In headless MCP, apply with edit_scene artwork.op paint-terrain using the same baseRevision, layerId and terrain."}
	if live == nil {
		terrainTool.Annotations = &mcp.ToolAnnotations{ReadOnlyHint: true}
	}
	addTool(server, terrainTool, func(_ context.Context, _ *mcp.CallToolRequest, in terrainPreviewInput) (*mcp.CallToolResult, terrainReview, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, terrainReview{}, err
		}
		if live == nil {
			preview, err := project.PreviewTerrain(saved, in.SceneID, in.BaseRevision, in.LayerID, in.Terrain, nil)
			return nil, terrainReview{TerrainPreview: preview}, err
		}
		preview, review, apply, err := project.PrepareTerrainReview(saved, in.SceneID, in.BaseRevision, in.LayerID, in.Terrain)
		result := terrainReview{TerrainPreview: preview}
		if err == nil && preview.Changed {
			result.ProposalID = live.preview(saved.Path, "Terrain", saved.Revision, terrainCandidate{in.SceneID, review}, apply)
		}
		return nil, result, err
	})
	addTool(server, &mcp.Tool{Name: "list_artwork", Description: "List artwork, Tiled terrain sets and saved scene usage by import. When available, imports include tileSheet with original PNG dimensions, tile size, column count, margin and spacing. Locate Tiled tiles by tiled.id or grid and atlas tiles by sourceCell. Tiled weights are available in tiled.probability and terrainSets colorProbabilities; omitted weights default to 1. Optional packId and kind (tile or sprite) narrow assets only; imports and revision still describe the full saved catalog.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(_ context.Context, _ *mcp.CallToolRequest, in artworkListInput) (*mcp.CallToolResult, assets, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, assets{}, err
		}
		items, err := in.ArtworkAssetFilter.List(saved)
		return nil, assets{Imports: project.ArtworkImportSummaries(saved.Project), Assets: items, Revision: saved.Revision}, err
	})
	addTool(server, &mcp.Tool{Name: "delete_artwork_import", Description: "Delete one unused artwork import by packId and saved baseRevision from list_artwork. If used, returns import_in_use with the referencing scenes."}, func(ctx context.Context, _ *mcp.CallToolRequest, in deleteImportInput) (*mcp.CallToolResult, deleteImportResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, deleteImportResult{}, err
		}
		next, err := liveWrite(ctx, live, saved.Path, func() (project.Snapshot, error) {
			return project.DeleteArtworkImport(saved.Path, in.DeleteArtworkImportInput)
		})
		var inUse *project.ArtworkImportInUse
		if errors.As(err, &inUse) {
			return &mcp.CallToolResult{IsError: true}, deleteImportResult{PackID: in.PackID, Code: "import_in_use", UsedBy: inUse.UsedBy}, nil
		}
		return nil, deleteImportResult{PackID: in.PackID, Revision: next.Revision}, err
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
	type worldExportInput struct {
		project.OpenInput
		project.TiledWorldInput
	}
	addTool(server, &mcp.Tool{Name: "export_world", Description: "Export selected sceneIds at baseRevision as one Tiled ZIP with shared images and a connection manifest that identifies excluded rooms.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(_ context.Context, _ *mcp.CallToolRequest, in worldExportInput) (*mcp.CallToolResult, archive, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, archive{}, err
		}
		files, err := web.StarterFiles()
		if err != nil {
			return nil, archive{}, err
		}
		data, err := project.ExportTiledWorld(saved, in.TiledWorldInput, files)
		if err != nil {
			return nil, archive{}, err
		}
		return nil, archive{saved.Revision, base64.StdEncoding.EncodeToString(data)}, nil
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
	addTool(server, &mcp.Tool{Name: "restore_scene_layer", Description: "Save or restore a complete reviewed blockout, tile layer stack, or removed actor using the editor's revision-checked draft and history transactions."}, func(ctx context.Context, _ *mcp.CallToolRequest, in restoreInput) (*mcp.CallToolResult, project.SceneResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, project.SceneResult{}, err
		}
		var result project.SceneResult
		if in.Blockout != nil {
			if in.Actor != nil || in.Layers != nil || in.CancelPendingRedo {
				return nil, result, fmt.Errorf("supply only one scene layer")
			}
			result, err = liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) {
				return project.RestoreBlockout(saved.Path, in.SceneID, project.RestoreBlockoutInput{Blockout: in.Blockout, BaseRevision: in.BaseRevision, AdvanceRevision: in.AdvanceRevision})
			})
		} else {
			input := project.RestoreArtworkInput{BaseRevision: in.BaseRevision, Actor: in.Actor, AdvanceRevision: in.AdvanceRevision, CancelPendingRedo: in.CancelPendingRedo}
			if in.Layers != nil {
				input.Layers = *in.Layers
			}
			result, err = liveWrite(ctx, live, saved.Path, func() (project.SceneResult, error) { return project.RestoreArtwork(saved.Path, in.SceneID, input) })
		}

		return nil, result, err
	})
}
