package project

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"strconv"
)

type RoomSize struct {
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Anchor string `json:"anchor"`
}

func setRoomInteger(raw json.RawMessage, key string, value int) (json.RawMessage, error) {
	start, end, _, err := manifestFieldSpan(raw, key)
	if err != nil {
		return nil, err
	}
	return replaceManifestField(raw, key, start, end, []byte(strconv.Itoa(value))), nil
}

// Walk the named fields through arrays of authored records. Preserve unknown
// fields, legacy key casing and exact numeric values everywhere else.
func translateRoomField(raw json.RawMessage, path []string, shift Point, bounds Scene) (json.RawMessage, error) {
	if len(raw) == 0 || bytes.Equal(raw, []byte("null")) {
		return raw, nil
	}
	if raw[0] == '[' {
		var items []json.RawMessage
		if err := json.Unmarshal(raw, &items); err != nil {
			return nil, err
		}
		for i, item := range items {
			next, err := translateRoomField(item, path, shift, bounds)
			if err != nil {
				return nil, err
			}
			items[i] = next
		}
		return json.Marshal(items)
	}
	if len(path) > 0 {
		key := path[0]
		start, end, _, err := manifestFieldSpan(raw, key)
		if err != nil || start == end {
			return raw, err
		}
		value, err := translateRoomField(raw[start:end], path[1:], shift, bounds)
		if err != nil {
			return nil, err
		}
		return replaceManifestField(raw, key, start, end, value), nil
	}
	// Entrances occupy one tile. Actor dimensions and footprint offsets are
	// already in pixels when the caller supplies pixel bounds.
	item := struct {
		TileArea
		Footprint *ActorFootprint
	}{TileArea: TileArea{Width: 1, Height: 1}}
	if err := json.Unmarshal(raw, &item); err != nil {
		return nil, err
	}
	item.X += shift.X
	item.Y += shift.Y
	if !item.inBounds(bounds) {
		return nil, fmt.Errorf("%w: resize would clip an authored object", ErrInvalidInput)
	}
	if fp := item.Footprint; fp != nil {
		area := TileArea{Point{item.X + fp.X, item.Y + fp.Y}, fp.Width, fp.Height}
		if !area.inBounds(bounds) {
			return nil, fmt.Errorf("%w: resize would clip an actor footprint", ErrInvalidInput)
		}
	}
	next, err := setRoomInteger(raw, "x", item.X)
	if err != nil {
		return nil, err
	}
	return setRoomInteger(next, "y", item.Y)
}

func resizeRoom(raw json.RawMessage, before Scene, size *RoomSize) (json.RawMessage, error) {
	if size == nil || !validSceneDimensions(size.Width, size.Height) {
		return nil, fmt.Errorf("%w: enter dimensions from 1 to 1024 tiles", ErrInvalidInput)
	}
	shift := Point{}
	switch size.Anchor {
	case "top-left":
	case "top-right":
		shift.X = size.Width - before.Width
	case "bottom-left":
		shift.Y = size.Height - before.Height
	case "bottom-right":
		shift = Point{size.Width - before.Width, size.Height - before.Height}
	default:
		return nil, fmt.Errorf("%w: choose a room corner", ErrInvalidInput)
	}
	bounds := Scene{Width: size.Width, Height: size.Height}
	var err error
	for _, path := range [][]string{{"entrances"}, {"exits"}, {"options", "bounds"}, {"blockout", "elements"}, {"blockout", "terrain"}, {"blockout", "collisionOverrides"}, {"tileLayers", "tiles"}, {"tileLayers", "terrainPlacements"}} {
		raw, err = translateRoomField(raw, path, shift, bounds)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", path[len(path)-1], err)
		}
	}
	raw, err = translateRoomField(raw, []string{"actors"}, Point{shift.X * pixelsPerTile, shift.Y * pixelsPerTile}, Scene{Width: size.Width * pixelsPerTile, Height: size.Height * pixelsPerTile})
	if err != nil {
		return nil, err
	}
	raw, err = setRoomInteger(raw, "width", size.Width)
	if err != nil {
		return nil, err
	}
	return setRoomInteger(raw, "height", size.Height)
}

const resizeReceiptKey = "resizeReceipt"

// Bind the receipt to the request and the resulting room. An unrelated room
// may change before a retry, but edited geometry must never acquire our Undo.
func resizeReceipt(room Scene, input SceneActionInput) (string, error) {
	data, err := json.Marshal(struct {
		WriteID, BaseRevision string
		Size                  *RoomSize
		Scene                 Scene
	}{input.ResizeWriteID, input.BaseRevision, input.Size, room})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(data)), nil
}

func applyRoomResize(path, id string, input SceneActionInput) (SceneResult, error) {
	if input.ResizeWriteID != "" && (len(input.ResizeWriteID) > 64 || !idPattern.MatchString(input.ResizeWriteID)) {
		return SceneResult{}, fmt.Errorf("%w: invalid resize write ID", ErrInvalidInput)
	}
	result, err := writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.Scenes, func(scene Scene) bool { return scene.ID == id })
		if index < 0 {
			return nil, "", ErrSceneNotFound
		}
		entry, err := resizeRoom(entries[index], current.Scenes[index], input.Size)
		if err != nil {
			return nil, "", err
		}
		if input.ResizeWriteID != "" {
			var room Scene
			if err := json.Unmarshal(entry, &room); err != nil {
				return nil, "", err
			}
			receipt, err := resizeReceipt(room, input)
			if err != nil {
				return nil, "", err
			}
			start, end, _, err := manifestFieldSpan(entry, resizeReceiptKey)
			if err != nil {
				return nil, "", err
			}
			entry = replaceManifestField(entry, resizeReceiptKey, start, end, []byte(strconv.Quote(receipt)))
		}
		entries[index] = entry
		return entries, id, nil
	})
	if input.ResizeWriteID == "" || !errors.Is(err, ErrStaleRevision) {
		return result, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return SceneResult{}, err
	}
	var manifest struct {
		Scenes []struct {
			Scene
			ResizeReceipt string `json:"resizeReceipt"`
		}
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		return SceneResult{}, err
	}
	for _, record := range manifest.Scenes {
		if record.ID != id || record.ResizeReceipt == "" {
			continue
		}
		receipt, err := resizeReceipt(record.Scene, input)
		if err != nil {
			return SceneResult{}, err
		}
		if receipt == record.ResizeReceipt {
			current, err := decodeSnapshot(data)
			return SceneResult{Snapshot: current, SceneID: id}, err
		}
	}
	return SceneResult{}, ErrStaleRevision
}
