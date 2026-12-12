package project

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

// ConnectionInput creates a new entrance and an exit targeting it, with an optional return.
// Positions and trigger dimensions are in tiles.
type ConnectionInput struct {
	BaseRevision       string            `json:"baseRevision"`
	SourceSceneID      string            `json:"sourceSceneId"`
	ExitName           string            `json:"exitName"`
	Trigger            TileArea          `json:"trigger" jsonschema:"Rectangle of departure tiles in the source scene"`
	DestinationSceneID string            `json:"destinationSceneId"`
	EntranceName       string            `json:"entranceName"`
	ExitFacing         string            `json:"exitFacing,omitempty"`
	EntranceFacing     string            `json:"entranceFacing,omitempty"`
	Velocity           string            `json:"velocity,omitempty"`
	ReturnRoute        *ReturnRouteInput `json:"returnRoute,omitempty" jsonschema:"Optional single-tile return trigger in the destination and existing entrance ID or new arrival tile in the source"`
	Arrival            Point             `json:"arrival" jsonschema:"Arrival tile in the destination scene"`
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
	entrance := Entrance{ID: fmt.Sprintf("entrance-%x", digest[:objectIDBytes]), Name: input.EntranceName, Facing: input.EntranceFacing, Point: input.Arrival}
	exit := Exit{
		ID: fmt.Sprintf("exit-%x", digest[:objectIDBytes]), Name: input.ExitName, Facing: input.ExitFacing, Velocity: input.Velocity,
		Point: input.Trigger.Point, Width: input.Trigger.Width, Height: input.Trigger.Height,
		Destination: Destination{SceneID: input.DestinationSceneID, EntranceID: entrance.ID},
	}
	return ConnectionResult{
		Revision: input.BaseRevision, SourceSceneID: input.SourceSceneID, Exit: exit,
		DestinationSceneID: input.DestinationSceneID, Entrance: entrance,
	}, nil
}

// Derive the reverse IDs from the reviewed request and the resolved return
// entrance. A moved or renamed existing entrance invalidates an old retry.
func (input ConnectionInput) plan(p Project) (ExitPreview, error) {
	c, err := input.endpoints()
	if err != nil {
		return ExitPreview{}, err
	}
	plan := ExitPreview{ConnectionResult: c}
	route := input.ReturnRoute
	if route == nil {
		return plan, nil
	}
	source, destination := sceneIndex(p, c.SourceSceneID), sceneIndex(p, c.DestinationSceneID)
	if source < 0 || destination < 0 || source == destination {
		return ExitPreview{}, fmt.Errorf("%w: choose two different existing rooms", ErrInvalidInput)
	}
	from, to := p.Scenes[source], p.Scenes[destination]
	arrival := Entrance{Name: "Return from " + to.Name, Point: route.Arrival}
	if route.EntranceID != "" {
		i := slices.IndexFunc(from.Entrances, func(e Entrance) bool { return e.ID == route.EntranceID })
		if i < 0 {
			return ExitPreview{}, fmt.Errorf("%w: return entrance %q not found in %s", ErrInvalidInput, route.EntranceID, from.Name)
		}
		arrival = from.Entrances[i]
	}
	plan.ReturnRoute = input.reverse(c, arrival, "Return to "+from.Name)
	return plan, nil
}

// Bind the generated names as well as the placements to the reviewed pair.
// On retry read those names from the endpoints, since rooms can be renamed.
func (input ConnectionInput) reverse(c ConnectionResult, arrival Entrance, name string) *ConnectionResult {
	if input.ReturnRoute.EntranceID == "" {
		arrival.ID = ""
	}
	key, _ := json.Marshal(struct {
		ExitID   string
		ExitName string
		Entrance Entrance
	}{c.Exit.ID, name, arrival})
	digest := sha256.Sum256(key)
	if arrival.ID == "" {
		arrival.ID = fmt.Sprintf("entrance-%x", digest[:objectIDBytes])
	}
	return &ConnectionResult{
		Revision: c.Revision, SourceSceneID: c.DestinationSceneID, DestinationSceneID: c.SourceSceneID, Entrance: arrival,
		Exit: Exit{ID: fmt.Sprintf("exit-%x", digest[:objectIDBytes]), Name: name, Width: 1, Height: 1,
			Point: input.ReturnRoute.Trigger, Destination: Destination{SceneID: c.SourceSceneID, EntranceID: arrival.ID}},
	}
}

func (input ConnectionInput) committed(p Project) (ExitPreview, bool) {
	c, err := input.endpoints()
	if err != nil || !c.present(p) {
		return ExitPreview{}, false
	}
	plan := ExitPreview{ConnectionResult: c}
	route := input.ReturnRoute
	if route == nil {
		return plan, true
	}
	from, to := p.Scenes[sceneIndex(p, c.SourceSceneID)], p.Scenes[sceneIndex(p, c.DestinationSceneID)]
	for _, exit := range to.Exits {
		if exit.Destination.SceneID != from.ID || exit.Point != route.Trigger {
			continue
		}
		for _, entry := range from.Entrances {
			if entry.ID != exit.Destination.EntranceID || (route.EntranceID != "" && route.EntranceID != entry.ID) {
				continue
			}
			candidate := input.reverse(c, entry, exit.Name)
			if candidate.Exit == exit && candidate.Entrance == entry {
				plan.ReturnRoute = candidate
				return plan, true
			}
		}
	}
	return ExitPreview{}, false
}

func (input ConnectionInput) stage(p Project) (ExitPreview, Project, error) {
	plan, err := input.plan(p)
	if err != nil {
		return ExitPreview{}, Project{}, err
	}
	p.Scenes = slices.Clone(p.Scenes)
	if err = plan.ConnectionResult.stage(p, true); err != nil {
		return ExitPreview{}, Project{}, err
	}
	if plan.ReturnRoute != nil {
		if err = plan.ReturnRoute.stage(p, input.ReturnRoute.EntranceID == ""); err != nil {
			return ExitPreview{}, Project{}, fmt.Errorf("return route: %w", err)
		}
	}
	if err = validateConnections(p); err != nil {
		return ExitPreview{}, Project{}, fmt.Errorf("%w: %v", ErrInvalidInput, err)
	}
	return plan, p, nil
}

func (c ConnectionResult) stage(p Project, newEntrance bool) error {
	source, destination := sceneIndex(p, c.SourceSceneID), sceneIndex(p, c.DestinationSceneID)
	if source < 0 {
		return fmt.Errorf("source exit in scene %q: %w", c.SourceSceneID, ErrSceneNotFound)
	}
	if destination < 0 {
		return fmt.Errorf("destination entrance in scene %q: %w", c.DestinationSceneID, ErrSceneNotFound)
	}
	if source == destination {
		return fmt.Errorf("%w: destination entrance must be in a different scene from source exit %q in %q", ErrInvalidInput, c.Exit.Name, c.SourceSceneID)
	}
	from, to := &p.Scenes[source], &p.Scenes[destination]
	if err := validatePlacement(*from, "exit", "", c.Exit.area()); err != nil {
		return fmt.Errorf("source exit in scene %q: %w", from.ID, err)
	}
	from.Exits = append(slices.Clip(from.Exits), c.Exit)
	if newEntrance {
		if err := validatePlacement(*to, "entrance", "", c.Entrance.area()); err != nil {
			return fmt.Errorf("destination entrance in scene %q: %w", to.ID, err)
		}
		to.Entrances = append(slices.Clip(to.Entrances), c.Entrance)
	}
	return nil
}

func PreviewConnection(snapshot Snapshot, input ConnectionInput) (ExitPreview, error) {
	if input.BaseRevision != snapshot.Revision {
		return ExitPreview{}, ErrStaleRevision
	}
	plan, _, err := input.stage(snapshot.Project)
	return plan, err
}

// ReviewConnection uses the ordinary project wire format so the editor can
// validate all references before showing a candidate on the map.
func ReviewConnection(path string, input ConnectionInput) (SceneResult, error) {
	snapshot, err := Load(path)
	if err != nil {
		return SceneResult{}, err
	}
	if snapshot.Revision != input.BaseRevision {
		return SceneResult{}, ErrStaleRevision
	}
	_, snapshot.Project, err = input.stage(snapshot.Project)
	return SceneResult{Snapshot: snapshot, SceneID: input.SourceSceneID}, err
}

func (c ConnectionResult) present(p Project) bool {
	from, to := sceneIndex(p, c.SourceSceneID), sceneIndex(p, c.DestinationSceneID)
	return from >= 0 && to >= 0 && slices.Contains(p.Scenes[from].Exits, c.Exit) && slices.Contains(p.Scenes[to].Entrances, c.Entrance)
}

func ApplyConnection(path string, input ConnectionInput) (ExitPreview, error) {
	plan, _, err := SaveConnection(path, input)
	return plan, err
}

func SaveConnection(path string, input ConnectionInput) (ExitPreview, SceneResult, error) {
	var plan ExitPreview
	saved, err := writeScenes(path, input.BaseRevision, func(p Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		var next Project
		var err error
		plan, next, err = input.stage(p)
		if err != nil {
			return nil, "", err
		}
		for _, id := range []string{input.SourceSceneID, input.DestinationSceneID} {
			i := sceneIndex(p, id)
			before, after := p.Scenes[i], next.Scenes[i]
			entries[i], err = appendConnections(entries[i], "exits", after.Exits[len(before.Exits):])
			if err != nil {
				return nil, "", err
			}
			entries[i], err = appendConnections(entries[i], "entrances", after.Entrances[len(before.Entrances):])
			if err != nil {
				return nil, "", err
			}
		}
		return entries, input.SourceSceneID, nil
	})
	if errors.Is(err, ErrStaleRevision) {
		current, loadErr := Load(path)
		if loadErr != nil {
			return ExitPreview{}, SceneResult{}, loadErr
		}
		if retry, ok := input.committed(current.Project); ok {
			plan = retry
			saved = SceneResult{Snapshot: current, SceneID: input.SourceSceneID}
			err = nil
		}
	}
	if err != nil {
		return ExitPreview{}, SceneResult{}, err
	}
	plan.Revision = saved.Revision
	if plan.ReturnRoute != nil {
		plan.ReturnRoute.Revision = saved.Revision
	}
	return plan, saved, nil
}
