package project

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type Entrance struct {
	Facing string `json:"facing,omitempty"`
	ID     string `json:"id"`
	Name   string `json:"name"`
	Point
}

type Destination struct {
	SceneID    string `json:"sceneId"`
	EntranceID string `json:"entranceId"`
}

type Exit struct {
	Facing      string      `json:"facing,omitempty"`
	Velocity    string      `json:"velocity,omitempty"`
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Width       int         `json:"width"`
	Height      int         `json:"height"`
	Destination Destination `json:"destination"`
	Point
}

func (e Entrance) area() TileArea { return TileArea{e.Point, 1, 1} }
func (e Exit) area() TileArea     { return TileArea{e.Point, e.Width, e.Height} }

// Check changed geometry on write so existing overlapping markers can still be opened and repaired.
func validatePlacement(scene Scene, kind, id string, area TileArea) error {
	if !area.inBounds(scene) {
		return fmt.Errorf("%w: keep the %s within the scene", ErrInvalidInput, kind)
	}
	var conflict string
	for _, entrance := range scene.Entrances {
		if kind == "entrance" && entrance.ID == id {
			if area == entrance.area() {
				return nil
			}
			continue
		}
		if conflict == "" && area.overlaps(entrance.area()) {
			conflict = fmt.Sprintf("entrance %q", entrance.Name)
		}
	}
	for _, exit := range scene.Exits {
		if kind == "exit" && exit.ID == id {
			if area == exit.area() {
				return nil
			}
			continue
		}
		if conflict == "" && area.overlaps(exit.area()) {
			conflict = fmt.Sprintf("exit %q", exit.Name)
		}
	}
	if conflict != "" {
		return fmt.Errorf("%w: the %s overlaps %s. Choose empty tiles", ErrInvalidInput, kind, conflict)
	}
	return nil
}

func validateConnections(p Project) error {
	entrances := make(map[string]map[string]bool, len(p.Scenes))
	for _, scene := range p.Scenes {
		ids := make(map[string]bool, len(scene.Entrances))
		for _, entrance := range scene.Entrances {
			if !validFacing(entrance.Facing) || !idPattern.MatchString(entrance.ID) || ids[entrance.ID] || strings.TrimSpace(entrance.Name) == "" ||
				!entrance.area().inBounds(scene) {
				return fmt.Errorf("invalid entrance %q in %s", entrance.Name, scene.Name)
			}
			ids[entrance.ID] = true
		}
		entrances[scene.ID] = ids
	}
	for _, scene := range p.Scenes {
		ids := make(map[string]bool, len(scene.Exits))
		for _, exit := range scene.Exits {
			if !validFacing(exit.Facing) || !validVelocity(exit.Velocity) || !idPattern.MatchString(exit.ID) || ids[exit.ID] || strings.TrimSpace(exit.Name) == "" ||
				!exit.area().inBounds(scene) {
				return fmt.Errorf("invalid exit %q in %s", exit.Name, scene.Name)
			}
			ids[exit.ID] = true
			to := exit.Destination
			if to.SceneID == scene.ID || !entrances[to.SceneID][to.EntranceID] {
				return fmt.Errorf("exit %q in %s needs an entrance in another scene. Relink or remove this exit before removing its destination", exit.Name, scene.Name)
			}
		}
	}
	return nil
}

func applyConnectionAction(path, sceneID string, input SceneActionInput) (SceneResult, error) {
	return writeScenes(path, input.BaseRevision, connectionEdit(sceneID, input))
}

func connectionEdit(sceneID string, input SceneActionInput) func(Project, []json.RawMessage) ([]json.RawMessage, string, error) {
	return func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.Scenes, func(s Scene) bool { return s.ID == sceneID })
		if index < 0 {
			return nil, "", ErrSceneNotFound
		}
		scene := current.Scenes[index]
		var err error
		switch input.Action {
		case "entrance", "remove-entrance":
			if input.Entrance == nil {
				return nil, "", fmt.Errorf("%w: entrance is required", ErrInvalidInput)
			}
			value := *input.Entrance
			value.Name = strings.TrimSpace(value.Name)
			remove := input.Action == "remove-entrance"
			pointIndex := slices.IndexFunc(scene.Entrances, func(e Entrance) bool { return e.ID == value.ID })
			if !remove {
				if value.ID != "" && pointIndex < 0 {
					return nil, "", fmt.Errorf("%w: entrance %q does not exist. Omit the entrance ID or use an empty ID to create a new entrance", ErrInvalidInput, value.ID)
				}
				if err := validatePlacement(scene, "entrance", value.ID, value.area()); err != nil {
					return nil, "", err
				}
			}
			add := value.ID == "" && !remove
			if add {
				value.ID = newObjectID("entrance")
			}
			entries[index], err = editConnection(entries[index], "entrances", value, pointIndex, add, remove)
		case "exit", "remove-exit":
			if input.Exit == nil {
				return nil, "", fmt.Errorf("%w: exit is required", ErrInvalidInput)
			}
			value := *input.Exit
			value.Name = strings.TrimSpace(value.Name)
			remove := input.Action == "remove-exit"
			if !remove {
				if err := validatePlacement(scene, "exit", value.ID, value.area()); err != nil {
					return nil, "", err
				}
			}
			add := value.ID == "" && !remove
			if add {
				value.ID = newObjectID("exit")
			}
			pointIndex := slices.IndexFunc(scene.Exits, func(e Exit) bool { return e.ID == value.ID })
			entries[index], err = editConnection(entries[index], "exits", value, pointIndex, add, remove)
			if err == nil && input.ReturnRoute != nil {
				if !add {
					return nil, "", fmt.Errorf("%w: create a return route alongside a new exit", ErrInvalidInput)
				}
				err = addReturnRoute(entries, current, index, value, *input.ReturnRoute)
			}
		}
		return entries, sceneID, err
	}
}

// When decoding repeated scenes arrays, encoding/json reuses scene structs by
// index. An omitted endpoint array can therefore come from an earlier member.
// Carry its original JSON into the writable scene, including endpoint metadata.
func preserveInheritedConnections(data []byte, scenes []json.RawMessage) error {
	var saved struct {
		Scenes []struct {
			Entrances json.RawMessage
			Exits     json.RawMessage
		}
	}
	if err := json.Unmarshal(data, &saved); err != nil {
		return err
	}
	for i, points := range saved.Scenes {
		if bytes.Equal(scenes[i], []byte("null")) {
			scenes[i] = []byte("{}")
		}
		for _, member := range []struct {
			name string
			raw  json.RawMessage
		}{{"entrances", points.Entrances}, {"exits", points.Exits}} {
			if len(member.raw) == 0 {
				continue
			}
			start, end, _, err := manifestFieldSpan(scenes[i], member.name)
			if err != nil {
				return err
			}
			if start == end {
				scenes[i] = replaceManifestField(scenes[i], member.name, start, end, member.raw)
			}
		}
	}
	return nil
}

func editConnection[T Entrance | Exit](scene json.RawMessage, field string, value T, index int, add, remove bool) (json.RawMessage, error) {
	if add {
		return appendConnections(scene, field, []T{value})
	}
	if index < 0 {
		return nil, fmt.Errorf("%w: connection point no longer exists", ErrInvalidInput)
	}
	return rewriteConnections(scene, field, func(entries []json.RawMessage) ([]json.RawMessage, error) {
		if remove {
			return slices.Delete(entries, index, index+1), nil
		}
		// Merge the authored fields over the saved point, retaining extra fields.
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(entries[index], &fields); err != nil {
			return nil, err
		}
		entry, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		for key := range fields {
			if strings.EqualFold(key, "facing") || field == "exits" && strings.EqualFold(key, "velocity") {
				delete(fields, key)
			}
		}
		if err := json.Unmarshal(entry, &fields); err != nil {
			return nil, err
		}
		entries[index], err = json.Marshal(fields)
		return entries, err
	})
}

func appendConnections[T Entrance | Exit](scene json.RawMessage, field string, additions []T) (json.RawMessage, error) {
	if len(additions) == 0 {
		return scene, nil
	}
	return rewriteConnections(scene, field, func(entries []json.RawMessage) ([]json.RawMessage, error) {
		entries = slices.Grow(entries, len(additions))
		for _, value := range additions {
			entry, err := json.Marshal(value)
			if err != nil {
				return nil, err
			}
			entries = append(entries, entry)
		}
		return entries, nil
	})
}

// Rewrite only the effective array member so legacy key casing and unknown
// fields on the scene and its other endpoints survive both editor and MCP saves.
func rewriteConnections(scene json.RawMessage, field string, edit func([]json.RawMessage) ([]json.RawMessage, error)) (json.RawMessage, error) {
	start, end, _, err := manifestFieldSpan(scene, field)
	if err != nil {
		return nil, err
	}
	var entries []json.RawMessage
	if start != end {
		if err := json.Unmarshal(scene[start:end], &entries); err != nil {
			return nil, err
		}
	}
	entries, err = edit(entries)
	if err != nil {
		return nil, err
	}
	array, err := json.Marshal(entries)
	if err != nil {
		return nil, err
	}
	return replaceManifestField(scene, field, start, end, array), nil
}

func addReturnRoute(entries []json.RawMessage, p Project, source int, forward Exit, route ReturnRouteInput) error {
	destination := sceneIndex(p, forward.Destination.SceneID)
	if destination < 0 || destination == source {
		return fmt.Errorf("%w: choose another destination scene", ErrInvalidInput)
	}
	from, to := p.Scenes[source], p.Scenes[destination]
	var err error
	if route.EntranceID == "" {
		entrance := Entrance{ID: newObjectID("entrance"), Name: "Return from " + to.Name, Point: route.Arrival}
		from.Exits = append(slices.Clip(from.Exits), forward)
		if err := validatePlacement(from, "entrance", "", entrance.area()); err != nil {
			return err
		}
		entries[source], err = editConnection(entries[source], "entrances", entrance, -1, true, false)
		if err != nil {
			return err
		}
		route.EntranceID = entrance.ID
	}
	reverse := Exit{ID: newObjectID("exit"), Name: "Return to " + from.Name, Point: route.Trigger, Width: 1, Height: 1, Destination: Destination{SceneID: from.ID, EntranceID: route.EntranceID}}
	if err = validatePlacement(to, "exit", "", reverse.area()); err != nil {
		return err
	}
	entries[destination], err = editConnection(entries[destination], "exits", reverse, -1, true, false)
	return err
}
