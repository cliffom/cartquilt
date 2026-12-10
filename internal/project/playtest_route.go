package project

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type PlaytestSpan struct {
	Direction string `json:"direction,omitempty" jsonschema:"left, right, up, or down"`
	Secondary string `json:"secondary,omitempty" jsonschema:"left, right, up, or down"`
	Jump      bool   `json:"jump,omitempty"`
	Ticks     int    `json:"ticks"`
}

type PlaytestTransition struct {
	SceneID     string      `json:"sceneId"`
	ExitID      string      `json:"exitId"`
	Destination Destination `json:"destination"`
}

type PlaytestExpectation struct {
	DestinationSceneID string               `json:"destinationSceneId,omitempty"`
	Transitions        []PlaytestTransition `json:"transitions,omitempty"`
}

type PlaytestRoute struct {
	ID         string              `json:"id"`
	Name       string              `json:"name"`
	SceneID    string              `json:"sceneId"`
	EntranceID string              `json:"entranceId,omitempty"`
	Inputs     []PlaytestSpan      `json:"inputs"`
	Expect     PlaytestExpectation `json:"expect"`
}

type SavePlaytestRouteInput struct {
	BaseRevision string        `json:"baseRevision"`
	Route        PlaytestRoute `json:"route"`
}

func validPlaytestDirection(value string) bool {
	switch value {
	case "", "up", "down", "left", "right":
		return true
	default:
		return false
	}
}

func validatePlaytestRoute(route PlaytestRoute) error {
	invalid := func(message string) error {
		return fmt.Errorf("%w: playtest route %q: %s", ErrInvalidInput, route.ID, message)
	}
	if !idPattern.MatchString(route.ID) || strings.TrimSpace(route.Name) == "" ||
		!idPattern.MatchString(route.SceneID) || (route.EntranceID != "" && !idPattern.MatchString(route.EntranceID)) {
		return invalid("provide a name, stable ID and starting scene")
	}
	if len(route.Inputs) == 0 {
		return invalid("record at least one input span")
	}
	ticks := 0
	for _, span := range route.Inputs {
		if span.Ticks < 1 || span.Ticks > 36000-ticks || !validPlaytestDirection(span.Direction) || !validPlaytestDirection(span.Secondary) {
			return invalid("use valid input directions and positive spans totaling at most 36000 ticks")
		}
		ticks += span.Ticks
	}
	if route.Expect.DestinationSceneID != "" {
		if len(route.Expect.Transitions) == 0 && idPattern.MatchString(route.Expect.DestinationSceneID) {
			return nil
		}
		return invalid("provide one destination or a sequence of transitions")
	}
	if len(route.Expect.Transitions) == 0 || len(route.Expect.Transitions) > ticks {
		return invalid("provide one destination or a sequence of transitions")
	}
	for _, transition := range route.Expect.Transitions {
		if !idPattern.MatchString(transition.SceneID) || !idPattern.MatchString(transition.ExitID) ||
			!idPattern.MatchString(transition.Destination.SceneID) || !idPattern.MatchString(transition.Destination.EntranceID) {
			return invalid("provide stable IDs for each expected transition")
		}
	}
	return nil
}

func SavePlaytestRoute(path string, input SavePlaytestRouteInput) (SceneResult, error) {
	route := input.Route
	route.Name = strings.TrimSpace(route.Name)
	if err := validatePlaytestRoute(route); err != nil {
		return SceneResult{}, err
	}
	return writeManifestArray(path, input.BaseRevision, "playtestRoutes", func(_ string, current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		sceneIndex := slices.IndexFunc(current.Scenes, func(scene Scene) bool { return scene.ID == route.SceneID })
		if sceneIndex == -1 {
			return nil, "", fmt.Errorf("%w: unknown start scene %q", ErrInvalidInput, route.SceneID)
		}
		if route.EntranceID != "" && !slices.ContainsFunc(current.Scenes[sceneIndex].Entrances, func(entrance Entrance) bool { return entrance.ID == route.EntranceID }) {
			return nil, "", fmt.Errorf("%w: unknown start entrance %q", ErrInvalidInput, route.EntranceID)
		}
		if route.Expect.DestinationSceneID != "" && !slices.ContainsFunc(current.Scenes, func(scene Scene) bool { return scene.ID == route.Expect.DestinationSceneID }) {
			return nil, "", fmt.Errorf("%w: unknown expected destination %q", ErrInvalidInput, route.Expect.DestinationSceneID)
		}
		encoded, err := json.Marshal(route)
		if err != nil {
			return nil, "", err
		}
		index := slices.IndexFunc(current.PlaytestRoutes, func(previous PlaytestRoute) bool { return previous.ID == route.ID })
		if index < 0 {
			entries = append(entries, encoded)
		} else {
			entries[index] = encoded
		}
		return entries, "", nil
	})
}
