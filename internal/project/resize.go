package project

import (
	"bytes"
	"encoding/json"
	"fmt"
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
	for _, path := range [][]string{{"entrances"}, {"exits"}, {"blockout", "elements"}, {"blockout", "terrain"}, {"blockout", "collisionOverrides"}, {"tileLayers", "tiles"}} {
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
