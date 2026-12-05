package project

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

// ConnectionInput creates a new entrance and a one-way exit targeting it.
// Positions and trigger dimensions are in tiles.
type ConnectionInput struct {
	BaseRevision       string   `json:"baseRevision"`
	SourceSceneID      string   `json:"sourceSceneId"`
	ExitName           string   `json:"exitName"`
	Trigger            TileArea `json:"trigger" jsonschema:"Rectangle of departure tiles in the source scene"`
	DestinationSceneID string   `json:"destinationSceneId"`
	EntranceName       string   `json:"entranceName"`
	Arrival            Point    `json:"arrival" jsonschema:"Arrival tile in the destination scene"`
}

type ConnectionResult struct {
	Revision           string   `json:"revision"`
	SourceSceneID      string   `json:"sourceSceneId"`
	Exit               Exit     `json:"exit"`
	DestinationSceneID string   `json:"destinationSceneId"`
	Entrance           Entrance `json:"entrance"`
}

type IncomingExit struct {
	SourceSceneID string `json:"sourceSceneId"`
	Exit          Exit   `json:"exit"`
}

type SceneInspection struct {
	Gameplay EffectiveGameplay `json:"gameplay"`
	Revision string            `json:"revision"`
	Scene    Scene             `json:"scene"`
	Incoming []IncomingExit    `json:"incoming"`
}

func sceneIndex(p Project, id string) int {
	return slices.IndexFunc(p.Scenes, func(s Scene) bool { return s.ID == id })
}

func InspectScene(snapshot Snapshot, id string) (SceneInspection, error) {
	index := sceneIndex(snapshot.Project, id)
	if index < 0 {
		return SceneInspection{}, fmt.Errorf("scene %q: %w", id, ErrSceneNotFound)
	}
	result := SceneInspection{Gameplay: snapshot.Project.gameplay(snapshot.Project.Scenes[index]), Revision: snapshot.Revision, Scene: snapshot.Project.Scenes[index], Incoming: []IncomingExit{}}
	for _, scene := range snapshot.Project.Scenes {
		for _, exit := range scene.Exits {
			if exit.Destination.SceneID == id {
				result.Incoming = append(result.Incoming, IncomingExit{scene.ID, exit})
			}
		}
	}
	return result, nil
}

func (input ConnectionInput) endpoints() (ConnectionResult, error) {
	input.ExitName = strings.TrimSpace(input.ExitName)
	input.EntranceName = strings.TrimSpace(input.EntranceName)
	// Include the reviewed revision and both endpoints, so a changed proposal
	// is distinguishable from a retry after a lost response.
	key, err := json.Marshal(input)
	if err != nil {
		return ConnectionResult{}, err
	}
	digest := sha256.Sum256(key)
	entrance := Entrance{ID: fmt.Sprintf("entrance-%x", digest[:objectIDBytes]), Name: input.EntranceName, Point: input.Arrival}
	exit := Exit{
		ID: fmt.Sprintf("exit-%x", digest[:objectIDBytes]), Name: input.ExitName,
		Point: input.Trigger.Point, Width: input.Trigger.Width, Height: input.Trigger.Height,
		Destination: Destination{SceneID: input.DestinationSceneID, EntranceID: entrance.ID},
	}
	return ConnectionResult{
		Revision: input.BaseRevision, SourceSceneID: input.SourceSceneID, Exit: exit,
		DestinationSceneID: input.DestinationSceneID, Entrance: entrance,
	}, nil
}

func (c ConnectionResult) validate(p Project) (source, destination int, err error) {
	source, destination = sceneIndex(p, c.SourceSceneID), sceneIndex(p, c.DestinationSceneID)
	if source < 0 {
		return 0, 0, fmt.Errorf("source exit in scene %q: %w", c.SourceSceneID, ErrSceneNotFound)
	}
	if destination < 0 {
		return 0, 0, fmt.Errorf("destination entrance in scene %q: %w", c.DestinationSceneID, ErrSceneNotFound)
	}
	if source == destination {
		return 0, 0, fmt.Errorf("%w: destination entrance must be in a different scene from source exit %q in %q", ErrInvalidInput, c.Exit.Name, c.SourceSceneID)
	}
	from, to := p.Scenes[source], p.Scenes[destination]
	if err := validatePlacement(from, "exit", "", c.Exit.area()); err != nil {
		return 0, 0, fmt.Errorf("source exit in scene %q: %w", from.ID, err)
	}
	if err := validatePlacement(to, "entrance", "", c.Entrance.area()); err != nil {
		return 0, 0, fmt.Errorf("destination entrance in scene %q: %w", to.ID, err)
	}
	p.Scenes = slices.Clone(p.Scenes)
	p.Scenes[source].Exits = append(slices.Clip(from.Exits), c.Exit)
	p.Scenes[destination].Entrances = append(slices.Clip(to.Entrances), c.Entrance)
	if err := validateConnections(p); err != nil {
		return 0, 0, fmt.Errorf("%w: %v", ErrInvalidInput, err)
	}
	return source, destination, nil
}

func PreviewConnection(snapshot Snapshot, input ConnectionInput) (ConnectionResult, error) {
	if input.BaseRevision != snapshot.Revision {
		return ConnectionResult{}, ErrStaleRevision
	}
	c, err := input.endpoints()
	if err != nil {
		return ConnectionResult{}, err
	}
	_, _, err = c.validate(snapshot.Project)
	return c, err
}

func ApplyConnection(path string, input ConnectionInput) (ConnectionResult, error) {
	c, err := input.endpoints()
	if err != nil {
		return ConnectionResult{}, err
	}
	saved, err := writeScenes(path, input.BaseRevision, func(p Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		from, to, err := c.validate(p)
		if err != nil {
			return nil, "", err
		}
		entries[from], err = editConnection(entries[from], "exits", c.Exit, -1, true, false)
		if err != nil {
			return nil, "", err
		}
		entries[to], err = editConnection(entries[to], "entrances", c.Entrance, -1, true, false)
		return entries, c.SourceSceneID, err
	})
	if errors.Is(err, ErrStaleRevision) {
		current, loadErr := Load(path)
		if loadErr != nil {
			return ConnectionResult{}, loadErr
		}
		from, to := sceneIndex(current.Project, c.SourceSceneID), sceneIndex(current.Project, c.DestinationSceneID)
		if from >= 0 && to >= 0 && slices.Contains(current.Project.Scenes[from].Exits, c.Exit) && slices.Contains(current.Project.Scenes[to].Entrances, c.Entrance) {
			c.Revision = current.Revision
			return c, nil
		}
	}
	if err != nil {
		return ConnectionResult{}, err
	}
	c.Revision = saved.Revision
	return c, nil
}
