package project

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

var ErrSceneNotFound = errors.New("scene no longer exists")

type ReturnRouteInput struct {
	Trigger    Point  `json:"trigger"`
	EntranceID string `json:"entranceId,omitempty"`
	Arrival    Point  `json:"arrival"`
}
type SceneActionInput struct {
	ReturnRoute            *ReturnRouteInput `json:"returnRoute,omitempty"`
	ResizeWriteID          string            `json:"resizeWriteId,omitempty"`
	Size                   *RoomSize         `json:"size,omitempty"`
	BaseRevision           string            `json:"baseRevision"`
	Action                 string            `json:"action"`
	Name                   string            `json:"name,omitempty"`
	Color                  string            `json:"color,omitempty"`
	World                  *Point            `json:"world,omitempty"`
	Entrance               *Entrance         `json:"entrance,omitempty"`
	Exit                   *Exit             `json:"exit,omitempty"`
	Blockout               []BlockoutEdit    `json:"blockout,omitempty"`
	Artwork                *ArtworkEdit      `json:"artwork,omitempty"`
	CancelPendingPlacement bool              `json:"cancelPendingPlacement,omitempty"`
	CancelPendingRemoval   bool              `json:"cancelPendingRemoval,omitempty"`
	CancelPendingGeometry  bool              `json:"cancelPendingGeometry,omitempty"`
}

func ApplySceneAction(path, id string, input SceneActionInput) (SceneResult, error) {
	name := strings.TrimSpace(input.Name)
	if !idPattern.MatchString(id) || input.BaseRevision == "" {
		return SceneResult{}, fmt.Errorf("%w: a scene ID and project revision are required", ErrInvalidInput)
	}
	if input.CancelPendingPlacement &&
		(input.Action != "artwork" || input.Artwork == nil || input.Artwork.Op != "place-sprite" || input.Artwork.HistoryWriteID == "") {
		return SceneResult{}, artworkError("provide the pending placement write ID")
	}
	if input.CancelPendingRemoval &&
		(input.Action != "artwork" || input.Artwork == nil || input.Artwork.Op != "remove-actor" || input.Artwork.HistoryWriteID == "") {
		return SceneResult{}, artworkError("provide the pending removal write ID")
	}
	if input.CancelPendingGeometry &&
		(input.Action != "artwork" || input.Artwork == nil || input.Artwork.Op != "edit-actor" || input.Artwork.HistoryWriteID == "") {
		return SceneResult{}, artworkError("provide the pending actor geometry write ID")
	}
	switch input.Action {
	case "rename":
		if name == "" {
			return SceneResult{}, fmt.Errorf("%w: enter a scene name", ErrInvalidInput)
		}
	case "color":
		if input.Color != "" && !sceneColorPattern.MatchString(input.Color) {
			return SceneResult{}, fmt.Errorf("%w: choose a six-digit hex color", ErrInvalidInput)
		}
	case "position":
		if !validWorldPosition(input.World) {
			return SceneResult{}, fmt.Errorf("%w: enter a valid world position", ErrInvalidInput)
		}
	case "duplicate", "delete":
	case "resize":
		return applyRoomResize(path, id, input)
	case "blockout":
		return applyBlockout(path, id, input.BaseRevision, input.Blockout)
	case "artwork":
		if input.Artwork == nil {
			return SceneResult{}, artworkError("provide an artwork operation")
		}
		edit := *input.Artwork
		edit.cancelPendingWrite = input.CancelPendingPlacement || input.CancelPendingRemoval || input.CancelPendingGeometry
		return applyArtwork(path, id, input.BaseRevision, edit)
	case "entrance", "exit", "remove-entrance", "remove-exit":
		return applyConnectionAction(path, id, input)
	default:
		return SceneResult{}, fmt.Errorf("%w: unknown scene action", ErrInvalidInput)
	}

	return writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.Scenes, func(scene Scene) bool { return scene.ID == id })
		if index < 0 {
			return nil, "", ErrSceneNotFound
		}
		if input.Action == "delete" {
			return slices.Delete(entries, index, index+1), id, nil
		}
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(entries[index], &fields); err != nil {
			return nil, "", err
		}
		switch input.Action {
		case "rename":
			fields["name"], _ = json.Marshal(name)
		case "color":
			if input.Color == "" {
				delete(fields, "color")
			} else {
				fields["color"], _ = json.Marshal(strings.ToLower(input.Color))
			}
		case "position":
			fields["world"], _ = json.Marshal(input.World)
		case "duplicate":
			world, err := placeScene(current.Scenes, current.Scenes[index], id, "")
			if err != nil {
				return nil, "", err
			}
			delete(fields, batchReceiptKey)
			delete(fields, resizeReceiptKey)
			delete(fields, "actorHistoryReceipts")
			delete(fields, actorRemovalReceiptsKey)
			delete(fields, actorGeometryReceiptsKey)
			delete(fields, deletedTileLayerTilesKey)
			if raw := fields["actors"]; len(raw) > 0 {
				var actors []json.RawMessage
				if err := json.Unmarshal(raw, &actors); err != nil {
					return nil, "", err
				}
				for index := range actors {
					record, err := setActorInsertionReceipt(actors[index], nil)
					if err != nil {
						return nil, "", err
					}
					actors[index] = record
				}
				fields["actors"], _ = json.Marshal(actors)
			}
			id = newObjectID("scene")
			fields["id"], _ = json.Marshal(id)
			fields["name"], _ = json.Marshal(current.Scenes[index].Name + " copy")
			fields["world"], _ = json.Marshal(world)
		}
		entry, err := json.Marshal(fields)
		if input.Action == "duplicate" {
			return append(entries, entry), id, err
		}
		entries[index] = entry
		return entries, id, err
	})
}
