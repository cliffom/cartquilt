package mcpserver

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"net/http"
	"slices"
	"time"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type DesktopBounds struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	Scale  float64 `json:"scale"`
}

type externalWorldChange struct {
	SceneID  string   `json:"sceneId,omitempty"`
	Name     string   `json:"name"`
	Changes  []string `json:"changes"`
	Overlaps []string `json:"overlaps"`
}

type sharedActors struct {
	ProjectID  string           `json:"projectId"`
	Revision   string           `json:"revision"`
	SceneID    string           `json:"sceneId"`
	Mode       string           `json:"mode"`
	Layer      string           `json:"layer"`
	ActorIDs   []string         `json:"actorIds"`
	Bounds     project.TileArea `json:"bounds"`
	Units      string           `json:"units"`
	Generation string           `json:"generation"`
	SceneDraft bool             `json:"sceneDraft"`
	ActorDraft bool             `json:"actorDraft"`
}

// Check the explicit selection against the manifest independently of the
// renderer. Never return private actor records or provisional identities.
func (s *sharedActors) matches(saved project.Saved, state desktopState) bool {
	if s.ProjectID != saved.Project.ID || s.ProjectID != state.ProjectID || s.Revision != saved.Revision || s.Revision != state.Revision || s.SceneID != state.SceneID || s.Mode != "sprites" || state.Mode != s.Mode || state.Desk != "scene" || s.Layer != "actors" || s.Units != "px" || s.Generation == "" || s.ActorDraft || len(s.ActorIDs) == 0 {
		return false
	}
	for _, scene := range saved.Project.Scenes {
		if scene.ID != s.SceneID {
			continue
		}
		wanted := make(map[string]bool, len(s.ActorIDs))
		for _, id := range s.ActorIDs {
			wanted[id] = true
		}
		if len(wanted) != len(s.ActorIDs) {
			return false
		}
		var left, top, right, bottom int
		for _, actor := range scene.Actors {
			if !wanted[actor.ID] {
				continue
			}
			if len(wanted) == len(s.ActorIDs) {
				left, top = actor.X, actor.Y
			}
			delete(wanted, actor.ID)
			left, top = min(left, actor.X), min(top, actor.Y)
			right, bottom = max(right, actor.X+actor.Width), max(bottom, actor.Y+actor.Height)
		}
		return len(wanted) == 0 && s.Bounds == (project.TileArea{Point: project.Point{X: left, Y: top}, Width: right - left, Height: bottom - top})
	}
	return false
}

type actorMove struct {
	SceneID      string         `json:"sceneId"`
	BaseRevision string         `json:"baseRevision"`
	Generation   string         `json:"generation"`
	Action       string         `json:"action"`
	Offset       *project.Point `json:"offset,omitempty"`
	ReviewID     string         `json:"reviewId,omitempty"`
}

type desktopState struct {
	ActorSelection       *sharedActors         `json:"actorSelection,omitempty"`
	ActorReviewID        string                `json:"actorReviewId,omitempty"`
	ExternalRevision     string                `json:"externalRevision,omitempty"`
	ExternalChanges      []externalWorldChange `json:"externalChanges,omitempty"`
	Path                 string                `json:"path"`
	ProjectID            string                `json:"projectId"`
	Revision             string                `json:"revision"`
	Desk                 string                `json:"desk"`
	SceneID              string                `json:"sceneId,omitempty"`
	Mode                 string                `json:"mode"`
	Dirty                bool                  `json:"dirty"`
	DirtySceneIDs        []string              `json:"dirtySceneIds"`
	Playtest             bool                  `json:"playtest"`
	PlaytestSceneID      string                `json:"playtestSceneId,omitempty"`
	PlaytestBlockoutOnly *bool                 `json:"playtestBlockoutOnly,omitempty"`
	ProposalID           string                `json:"proposalId,omitempty"`
	Blockers             []string              `json:"blockers"`
}

type desktopAreaMove struct {
	LayerID      string           `json:"layerId"`
	Area         project.TileArea `json:"area"`
	Offset       project.Point    `json:"offset"`
	BaseRevision string           `json:"baseRevision"`
}

type desktopCommand struct {
	ActorMove        *actorMove       `json:"actorMove,omitempty"`
	ExternalRevision string           `json:"externalRevision,omitempty"`
	KeepPositions    bool             `json:"keepPositions,omitempty"`
	Move             *desktopAreaMove `json:"move,omitempty"`
	ID               string           `json:"id"`
	Action           string           `json:"action"`
	SceneID          string           `json:"sceneId,omitempty"`
	Mode             string           `json:"mode,omitempty"`
	EntranceID       string           `json:"entranceId,omitempty"`
	BlockoutOnly     bool             `json:"blockoutOnly,omitempty"`
	reply            chan desktopReply
}

type desktopReply struct {
	State     desktopState   `json:"state"`
	Bounds    *DesktopBounds `json:"bounds,omitempty"`
	ViewToken string         `json:"viewToken,omitempty"`
	Error     string         `json:"error,omitempty"`
	path      string
}

type activeCommand struct {
	*desktopCommand
	path string
}

func (l *Live) SetCapture(capture func(context.Context, DesktopBounds) ([]byte, error)) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.capture = capture
}

func (l *Live) control(ctx context.Context, path string, command desktopCommand) (desktopReply, error) {
	l.mu.Lock()
	if l.command != nil {
		l.mu.Unlock()
		return desktopReply{}, errors.New("another desktop command is in progress")
	}
	command.ID = rand.Text()
	command.reply = make(chan desktopReply, 1)
	pending := &activeCommand{&command, path}
	l.command = pending
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		l.command = nil
		l.mu.Unlock()
	}()
	timer := time.NewTimer(8 * time.Second)
	defer timer.Stop()
	var reply desktopReply
	select {
	case reply = <-command.reply:
	case <-ctx.Done():
		return reply, ctx.Err()
	case <-timer.C:
		return reply, errors.New("desktop did not respond; open the project in the running Cartquilt window and retry")
	}
	if reply.Error != "" {
		return reply, errors.New(reply.Error)
	}
	reply.State.Path = reply.path
	if command.Action != "status" && command.Action != "review-actor-move" {
		reply.State.ActorSelection = nil
		reply.State.ActorReviewID = ""
	} else if selection := reply.State.ActorSelection; selection != nil {
		saved, openErr := project.Open(project.OpenInput{Path: reply.path})
		if openErr != nil || !selection.matches(saved, reply.State) {
			reply.State.ActorSelection = nil
			reply.State.ActorReviewID = ""
			reply.State.Blockers = append(reply.State.Blockers, "The shared actor selection is stale. Refresh and share again.")
		}
	}
	return reply, nil
}

func (l *Live) acknowledgeCommand(w http.ResponseWriter, r *http.Request, path string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.command == nil || l.command.ID != r.PathValue("id") || (l.command.path != "" && l.command.path != path) {
		http.Error(w, "desktop command expired", http.StatusConflict)
		return
	}
	var reply desktopReply
	// A reply can list drafts for every scene in a large World.
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&reply); err != nil {
		http.Error(w, "invalid desktop reply", http.StatusBadRequest)
		return
	}
	reply.path = path
	if reply.State.DirtySceneIDs == nil {
		reply.State.DirtySceneIDs = []string{}
	}
	if p := l.projects[path]; p != nil && p.Proposal != nil && !p.Proposal.Stale {
		reply.State.ProposalID = p.Proposal.ID
	}
	select {
	case l.command.reply <- reply:
	default:
	}
	w.WriteHeader(http.StatusNoContent)
}

type desktopInput struct {
	Path       string `json:"path,omitempty" jsonschema:"Optional active project path. If supplied, it must match the open desktop project."`
	Action     string `json:"action,omitempty"`
	SceneID    string `json:"sceneId,omitempty"`
	Mode       string `json:"mode,omitempty"`
	EntranceID string `json:"entranceId,omitempty"`
}

type desktopPlaytestInput struct {
	desktopInput
	BlockoutOnly bool `json:"blockoutOnly,omitempty" jsonschema:"For start, show blockout terrain and hide scene artwork. Defaults to false."`
}

type desktopOutput struct {
	desktopState
}

func (l *Live) addDesktopTools(server *mcp.Server) {
	addTool(server, &mcp.Tool{Name: "desktop_session", Description: "Report the active desktop project, scene, editor mode, unsaved changes (including dirtySceneIds for World map cards), playtest, pending proposal, external World changes and mutation blockers. actorSelection lists saved IDs and pixel bounds only while explicitly shared in Sprites. Use its generation for review_actor_move.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, desktopOutput, error) {
		reply, err := l.control(ctx, "", desktopCommand{Action: "status"})
		return nil, desktopOutput{reply.State}, err
	})
	addTool(server, &mcp.Tool{Name: "navigate_desktop", Description: "Focus the World map with action world (optional sceneId), or open a scene with action scene and its stable sceneId. Set mode to blockout, tileLayers or sprites. Omit mode to resume the room’s last tab in this workspace (initially blockout)."}, func(ctx context.Context, _ *mcp.CallToolRequest, in desktopInput) (*mcp.CallToolResult, desktopOutput, error) {
		if (in.Action != "world" && in.Action != "scene") || (in.Action == "scene" && in.SceneID == "") ||
			(in.Mode != "" && (in.Action != "scene" || (in.Mode != "blockout" && in.Mode != "tileLayers" && in.Mode != "sprites"))) {
			return nil, desktopOutput{}, errors.New("choose world or scene, with a stable scene ID and valid editor mode for scene")
		}
		reply, err := l.runDesktop(ctx, in, in.Action, false)
		return nil, desktopOutput{reply.State}, err
	})
	addTool(server, &mcp.Tool{Name: "desktop_playtest", Description: "Start, inspect, or stop the actual desktop playtest. Start from the current view or pass a sceneId and optional entranceId. Set blockoutOnly on start to hide scene artwork."}, func(ctx context.Context, _ *mcp.CallToolRequest, in desktopPlaytestInput) (*mcp.CallToolResult, desktopOutput, error) {
		if in.Action != "start" && in.Action != "stop" && in.Action != "status" {
			return nil, desktopOutput{}, errors.New("choose start, status or stop")
		}
		if in.BlockoutOnly && in.Action != "start" {
			return nil, desktopOutput{}, errors.New("blockoutOnly applies to start")
		}
		reply, err := l.runDesktop(ctx, in.desktopInput, in.Action, in.BlockoutOnly)
		return nil, desktopOutput{reply.State}, err
	})
	type actorInput struct {
		project.OpenInput
		actorMove
	}
	addTool(server, &mcp.Tool{Name: "review_actor_move", Description: "Use the actorSelection from desktop_session. Pass its sceneId, revision as baseRevision and generation. action preview suggests a nonzero whole-pixel offset {x,y} for exactly these actors. For stage or dismiss pass the returned actorReviewId as reviewId instead of offset. Stage makes one undoable Sprites draft. Only Save sprites persists the move."}, func(ctx context.Context, _ *mcp.CallToolRequest, in actorInput) (*mcp.CallToolResult, desktopOutput, error) {
		if in.Generation == "" || in.SceneID == "" || in.BaseRevision == "" {
			return nil, desktopOutput{}, errors.New("use the scene, revision and generation shared in desktop_session")
		}
		switch in.Action {
		case "preview":
			if in.Offset == nil || *in.Offset == (project.Point{}) || in.ReviewID != "" {
				return nil, desktopOutput{}, errors.New("preview requires a nonzero pixel offset and no reviewId")
			}
		case "stage", "dismiss":
			if in.ReviewID == "" || in.Offset != nil {
				return nil, desktopOutput{}, errors.New("stage or dismiss requires the displayed reviewId and no offset")
			}
		default:
			return nil, desktopOutput{}, errors.New("choose preview, stage or dismiss")
		}
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, desktopOutput{}, err
		}
		if in.Action != "dismiss" && saved.Revision != in.BaseRevision {
			return nil, desktopOutput{}, project.ErrStaleRevision
		}
		reply, err := l.control(ctx, saved.Path, desktopCommand{Action: "review-actor-move", ActorMove: &in.actorMove})
		return nil, desktopOutput{reply.State}, err
	})
	type moveInput struct {
		project.OpenInput
		SceneID string `json:"sceneId"`
		desktopAreaMove
	}
	addTool(server, &mcp.Tool{Name: "move_artwork_and_terrain", Description: "Stage one undoable move of the painted cells on a visible artwork layer and authored terrain inside the same scene rectangle. Offset is in tiles. Complete artwork stamps keep their Terrain placement at aligned destinations. Moving part of a stamp or dropping it off the Terrain grid removes that placement. A blocked move leaves both layers intact. Save or Undo in the desktop."}, func(ctx context.Context, _ *mcp.CallToolRequest, in moveInput) (*mcp.CallToolResult, desktopOutput, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, desktopOutput{}, err
		}
		if saved.Revision != in.BaseRevision {
			return nil, desktopOutput{}, project.ErrStaleRevision
		}
		reply, err := l.control(ctx, saved.Path, desktopCommand{Action: "move-artwork-and-terrain", SceneID: in.SceneID, Move: &in.desktopAreaMove})
		return nil, desktopOutput{reply.State}, err
	})
	type worldReviewInput struct {
		project.OpenInput
		ExternalRevision string `json:"externalRevision"`
		Decision         string `json:"decision" jsonschema:"keep-local-positions or use-saved-positions"`
	}
	addTool(server, &mcp.Tool{Name: "review_world_changes", Description: "Load the external World revision reported by desktop_session. Explicitly keep pending map positions or replace overlapping positions with the saved values. Other scene drafts remain available."}, func(ctx context.Context, _ *mcp.CallToolRequest, in worldReviewInput) (*mcp.CallToolResult, desktopOutput, error) {
		if in.Decision != "keep-local-positions" && in.Decision != "use-saved-positions" {
			return nil, desktopOutput{}, errors.New("choose keep-local-positions or use-saved-positions")
		}
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, desktopOutput{}, err
		}
		if saved.Revision != in.ExternalRevision {
			return nil, desktopOutput{}, project.ErrStaleRevision
		}
		reply, err := l.control(ctx, saved.Path, desktopCommand{Action: "review-world-changes", ExternalRevision: in.ExternalRevision, KeepPositions: in.Decision == "keep-local-positions"})
		return nil, desktopOutput{reply.State}, err
	})
	type captureOutput struct {
		desktopState
		Width  int `json:"width"`
		Height int `json:"height"`
	}
	addTool(server, &mcp.Tool{Name: "capture_desktop", Description: "Capture a PNG of the visible desktop World map or scene canvas with project, scene and revision context.", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(ctx context.Context, _ *mcp.CallToolRequest, in struct {
		Path string `json:"path,omitempty"`
	}) (*mcp.CallToolResult, captureOutput, error) {
		reply, err := l.runDesktop(ctx, desktopInput{Path: in.Path}, "capture", false)
		if err != nil {
			return nil, captureOutput{}, err
		}
		l.mu.Lock()
		capture := l.capture
		l.mu.Unlock()
		bounds := reply.Bounds
		if capture == nil || reply.ViewToken == "" || bounds == nil || bounds.X < 0 || bounds.Y < 0 || bounds.X > 8192 || bounds.Y > 8192 || bounds.Width <= 0 || bounds.Height <= 0 || bounds.Width > 8192 || bounds.Height > 8192 || bounds.Scale <= 0 || bounds.Scale > 8 {
			return nil, captureOutput{}, errors.New("no visible desktop canvas; open the World map or a scene")
		}
		data, err := capture(ctx, *bounds)
		if err != nil {
			return nil, captureOutput{}, err
		}
		// The native snapshot runs asynchronously on the UI thread. A second
		// observation fences route, project and revision changes while it ran.
		current, err := l.control(ctx, reply.path, desktopCommand{Action: "capture"})
		if err != nil {
			return nil, captureOutput{}, fmt.Errorf("could not verify the desktop view after capture: %w", err)
		}
		if !sameCaptureView(reply, current) {
			return nil, captureOutput{}, errors.New("desktop view changed during capture; retry from the current view")
		}
		config, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return nil, captureOutput{}, fmt.Errorf("invalid desktop PNG: %w", err)
		}
		result := &mcp.CallToolResult{Content: []mcp.Content{&mcp.ImageContent{Data: data, MIMEType: "image/png"}}}
		return result, captureOutput{reply.State, config.Width, config.Height}, nil
	})
}

func sameCaptureView(before, after desktopReply) bool {
	return before.Bounds != nil && after.Bounds != nil && *before.Bounds == *after.Bounds &&
		before.ViewToken == after.ViewToken && before.path == after.path &&
		before.State.ProjectID == after.State.ProjectID && before.State.Revision == after.State.Revision &&
		before.State.Desk == after.State.Desk && before.State.SceneID == after.State.SceneID &&
		before.State.Mode == after.State.Mode && before.State.Dirty == after.State.Dirty &&
		slices.Equal(before.State.DirtySceneIDs, after.State.DirtySceneIDs) &&
		before.State.ProposalID == after.State.ProposalID && before.State.Playtest == after.State.Playtest
}

func (l *Live) runDesktop(ctx context.Context, in desktopInput, action string, blockoutOnly bool) (desktopReply, error) {
	path := ""
	if in.Path != "" {
		saved, err := project.Open(project.OpenInput{Path: in.Path})
		if err != nil {
			return desktopReply{}, err
		}
		path = saved.Path
	}
	reply, err := l.control(ctx, path, desktopCommand{Action: action, SceneID: in.SceneID, Mode: in.Mode, EntranceID: in.EntranceID, BlockoutOnly: blockoutOnly})
	if err == nil && action != "status" && reply.State.ProjectID == "" {
		err = fmt.Errorf("open a project in the desktop before using %s", action)
	}
	return reply, err
}
