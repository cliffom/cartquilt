package project

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"

	"github.com/gofrs/flock"
)

var (
	ErrStaleRevision = errors.New("project changed on disk")
	ErrProjectBusy   = errors.New("another operation is saving this project; try again")
)

type AddSceneInput struct {
	Options      *SceneOptions `json:"options,omitempty"`
	Layers       []string      `json:"layers,omitempty"`
	SceneType    string        `json:"sceneType,omitempty" jsonschema:"Scene type: logo, platformer, or top-down (default)."`
	SceneID      string        `json:"sceneId,omitempty" jsonschema:"Optional unique scene ID. Reuse the same ID when retrying a creation."`
	BaseRevision string        `json:"baseRevision"`
	Name         string        `json:"name"`
	Width        int           `json:"width"`
	Height       int           `json:"height"`
	World        *Point        `json:"world,omitempty" jsonschema:"Optional initial position on the World map."`
}

type SceneResult struct {
	Snapshot
	SceneID              string `json:"sceneId"`
	RemovedActor         string `json:"removedActor,omitempty"`
	ActorHistoryReplayed bool   `json:"actorHistoryReplayed,omitempty"`
	ActorHistoryCanceled bool   `json:"actorHistoryCanceled,omitempty"`
}

func AddScene(path string, input AddSceneInput) (SceneResult, error) {
	profile := input.SceneType
	if profile == "" {
		profile = DefaultMovementProfile
	}
	if !validSceneType(profile) {
		return SceneResult{}, blockoutError("choose a logo, platformer, or top-down scene type")
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || !validSceneDimensions(input.Width, input.Height) || input.BaseRevision == "" {
		return SceneResult{}, fmt.Errorf("%w: enter a scene name and dimensions from %d to %d tiles", ErrInvalidInput, minSceneTiles, maxSceneTiles)
	}

	if input.World != nil && !validWorldPosition(input.World) {
		return SceneResult{}, fmt.Errorf("%w: enter a valid world position", ErrInvalidInput)
	}

	// Older clients omit the ID. A caller that supplies one can safely replay a create
	// when the manifest was committed but the response did not reach the caller.
	id := input.SceneID
	if id == "" {
		id = newObjectID("scene")
	} else if !idPattern.MatchString(id) {
		return SceneResult{}, fmt.Errorf("%w: invalid scene ID", ErrInvalidInput)
	}
	find := func(scene Scene) bool { return scene.ID == id }
	result, err := writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		if slices.ContainsFunc(current.Scenes, find) {
			return nil, "", ErrStaleRevision
		}
		world := input.World
		if world == nil {
			position, err := nextScenePosition(current)
			if err != nil {
				return nil, "", err
			}
			world = &position
		}
		scene := Scene{
			ID:   id,
			Name: name, Width: input.Width, Height: input.Height,
			World: *world, Actors: []Actor{},
		}
		scene.Options = input.Options
		for i, name := range input.Layers {
			scene.TileLayers = append(scene.TileLayers, TileLayer{ID: fmt.Sprintf("layer-%d", i+1), Name: name, Tiles: []PaintedTile{}})
		}
		if profile != DefaultMovementProfile {
			scene.Blockout = &Blockout{Profile: profile}
		}
		entry, err := json.Marshal(scene)
		return append(entries, entry), scene.ID, err
	})
	if input.SceneID != "" && errors.Is(err, ErrStaleRevision) {
		current, loadErr := Load(path)
		if loadErr != nil {
			return SceneResult{}, loadErr
		}
		if i := slices.IndexFunc(current.Project.Scenes, find); i >= 0 {
			scene := current.Project.Scenes[i]
			layerNames := make([]string, 0, len(scene.TileLayers))
			for _, layer := range scene.TileLayers {
				layerNames = append(layerNames, layer.Name)
			}
			if reflect.DeepEqual(scene.Options, input.Options) && slices.Equal(layerNames, input.Layers) && scene.sceneType() == profile && scene.Name == name && scene.Width == input.Width && scene.Height == input.Height &&
				(input.World == nil || scene.World == *input.World) {
				return SceneResult{Snapshot: current, SceneID: id}, nil
			}
		}
	}
	return result, err
}

func validWorldPosition(point *Point) bool {
	return point != nil &&
		point.X >= minWorldCoordinate && point.X <= maxWorldCoordinate &&
		point.Y >= minWorldCoordinate && point.Y <= maxWorldCoordinate
}

func nextScenePosition(current Project) (Point, error) {
	last := -newSceneSpacing
	for _, scene := range current.Scenes {
		last = max(last, scene.World.X)
	}
	if last > maxWorldCoordinate-newSceneSpacing {
		return Point{}, fmt.Errorf("%w: move the rightmost scene left to make room for another scene", ErrInvalidInput)
	}
	return Point{X: last + newSceneSpacing}, nil
}

func newObjectID(kind string) string {
	var id [objectIDBytes]byte
	rand.Read(id[:])
	return fmt.Sprintf("%s-%x", kind, id)
}

func writeScenes(path, baseRevision string, edit func(Project, []json.RawMessage) ([]json.RawMessage, string, error)) (SceneResult, error) {
	return writeManifestArray(path, baseRevision, "scenes", func(_ string, current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		return edit(current, entries)
	})
}

// Locate the last matching member and count case-insensitive matches. For an absent
// field, both offsets point to the closing brace of the validated project object.
func manifestFieldSpan(data []byte, field string) (start, end, matches int, err error) {
	spans, err := manifestFieldSpans(data, field)
	if err != nil || len(spans) == 0 {
		return len(data) - 1, len(data) - 1, 0, err
	}
	last := spans[len(spans)-1]
	return last.start, last.end, len(spans), nil
}

type fieldSpan struct{ start, end int }

func manifestFieldSpans(data []byte, field string) ([]fieldSpan, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	if _, err := decoder.Token(); err != nil {
		return nil, err
	}
	var spans []fieldSpan
	var value json.RawMessage
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			return nil, err
		}
		if err := decoder.Decode(&value); err != nil {
			return nil, err
		}
		if strings.EqualFold(key.(string), field) {
			end := int(decoder.InputOffset())
			spans = append(spans, fieldSpan{end - len(value), end})
		}
	}
	return spans, nil
}

func writeManifestArray(path, baseRevision, field string, edit func(string, Project, []json.RawMessage) ([]json.RawMessage, string, error)) (SceneResult, error) {
	return writeManifest(path, baseRevision, func(path string, current Project, data []byte) ([]byte, string, error) {
		return editManifestArray(current, data, field, func(p Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
			return edit(path, p, entries)
		})
	})
}
func editManifestArray(current Project, data []byte, field string, edit func(Project, []json.RawMessage) ([]json.RawMessage, string, error)) ([]byte, string, error) {
	start, end, matches, err := manifestFieldSpan(data, field)
	if err != nil {
		return nil, "", err
	}
	var entries []json.RawMessage
	if start < end {
		if err := json.Unmarshal(data[start:end], &entries); err != nil {
			return nil, "", err
		}
	}
	if field == "scenes" && matches > 1 {
		if err := preserveInheritedConnections(data, entries); err != nil {
			return nil, "", err
		}
	}
	entries, id, err := edit(current, entries)
	if err != nil {
		return nil, "", err
	}
	array, err := json.Marshal(entries)
	if err != nil {
		return nil, "", err
	}
	return replaceManifestField(data, field, start, end, array), id, nil
}

func writeManifest(path, baseRevision string, edit func(string, Project, []byte) ([]byte, string, error)) (SceneResult, error) {
	path, err := canonicalPath(path)
	if err != nil {
		return SceneResult{}, err
	}
	dir := filepath.Dir(path)
	// Keep the lock on a separate inode so it remains valid when the manifest is replaced.
	lock := flock.New(filepath.Join(dir, "."+filepath.Base(path)+".lock"), flock.SetPermissions(privateFileMode))
	defer lock.Close()
	locked, err := lock.TryLock()
	if err != nil {
		return SceneResult{}, err
	}
	if !locked {
		return SceneResult{}, ErrProjectBusy
	}

	info, err := os.Stat(path)
	if err != nil {
		return SceneResult{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return SceneResult{}, err
	}
	current, err := decodeSnapshot(data)
	if err != nil {
		return SceneResult{}, err
	}
	if current.Revision != baseRevision {
		return SceneResult{}, ErrStaleRevision
	}

	data = bytes.TrimSpace(data)
	candidate, id, err := edit(path, current.Project, data)
	if err != nil {
		return SceneResult{}, err
	}
	var formatted bytes.Buffer
	if err := json.Indent(&formatted, candidate, "", "  "); err != nil {
		return SceneResult{}, err
	}
	formatted.WriteByte('\n')
	updated := formatted.Bytes()

	next, err := decodeSnapshot(updated)
	if err != nil {
		return SceneResult{}, err
	}
	temp, err := writeCandidate(dir, updated, info.Mode().Perm())
	if err != nil {
		return SceneResult{}, err
	}
	defer os.Remove(temp)
	latest, err := Load(path)
	if err != nil {
		return SceneResult{}, err
	}
	if latest.Revision != current.Revision {
		return SceneResult{}, ErrStaleRevision
	}
	if err := os.Rename(temp, path); err != nil {
		return SceneResult{}, err
	}
	return SceneResult{Snapshot: next, SceneID: id}, nil
}

func replaceManifestField(data []byte, field string, start, end int, array []byte) []byte {
	var candidate bytes.Buffer
	candidate.Write(data[:start])
	if start == end {
		if len(bytes.TrimSpace(data[1:start])) > 0 {
			candidate.WriteByte(',')
		}
		fmt.Fprintf(&candidate, "%q:", field)
	}
	candidate.Write(array)
	candidate.Write(data[end:])
	return candidate.Bytes()
}
