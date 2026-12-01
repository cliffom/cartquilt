package project

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/gofrs/flock"
)

var (
	ErrStaleRevision = errors.New("project changed on disk")
	ErrProjectBusy   = errors.New("another operation is saving this project; try again")
)

type AddSceneInput struct {
	SceneID      string `json:"sceneId,omitempty" jsonschema:"Optional unique scene ID. Reuse the same ID when retrying a creation."`
	BaseRevision string `json:"baseRevision"`
	Name         string `json:"name"`
	Width        int    `json:"width"`
	Height       int    `json:"height"`
	World        *Point `json:"world,omitempty" jsonschema:"Optional initial position on the World map."`
}

type SceneResult struct {
	Snapshot
	SceneID              string `json:"sceneId"`
	RemovedActor         string `json:"removedActor,omitempty"`
	ActorHistoryReplayed bool   `json:"actorHistoryReplayed,omitempty"`
	ActorHistoryCanceled bool   `json:"actorHistoryCanceled,omitempty"`
}

func AddScene(path string, input AddSceneInput) (SceneResult, error) {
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
		world := nextScenePosition(current)
		if input.World != nil {
			world = *input.World
		}
		scene := Scene{
			ID:   id,
			Name: name, Width: input.Width, Height: input.Height,
			World: world, Actors: []Actor{},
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
			if scene.Name == name && scene.Width == input.Width && scene.Height == input.Height &&
				(input.World == nil || scene.World == *input.World) {
				return SceneResult{Snapshot: current, SceneID: id}, nil
			}
		}
	}
	return result, err
}

func validWorldPosition(point *Point) bool {
	return point != nil &&
		int64(point.X) >= -maxBrowserInteger && int64(point.X) <= maxBrowserInteger &&
		int64(point.Y) >= -maxBrowserInteger && int64(point.Y) <= maxBrowserInteger
}

func nextScenePosition(current Project) Point {
	last := -newSceneSpacing
	for _, scene := range current.Scenes {
		last = max(last, scene.World.X)
	}
	return Point{X: last + newSceneSpacing}
}

func newObjectID(kind string) string {
	var id [objectIDBytes]byte
	rand.Read(id[:])
	return fmt.Sprintf("%s-%x", kind, id)
}

func writeScenes(path, baseRevision string, edit func(Project, []json.RawMessage) ([]json.RawMessage, string, error)) (SceneResult, error) {
	return writeManifest(path, baseRevision, func(_ string, current Project, manifest map[string]json.RawMessage) (string, error) {
		var entries []json.RawMessage
		if err := json.Unmarshal(manifest["scenes"], &entries); err != nil {
			return "", err
		}
		entries, id, err := edit(current, entries)
		if err != nil {
			return "", err
		}
		manifest["scenes"], err = json.Marshal(entries)
		return id, err
	})
}

func writeManifest(path, baseRevision string, edit func(string, Project, map[string]json.RawMessage) (string, error)) (SceneResult, error) {
	path, err := filepath.EvalSymlinks(path)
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

	// Preserve additional manifest fields and the full JSON of unchanged scenes.
	var manifest map[string]json.RawMessage
	if err := json.Unmarshal(data, &manifest); err != nil {
		return SceneResult{}, err
	}
	id, err := edit(path, current.Project, manifest)
	if err != nil {
		return SceneResult{}, err
	}
	updated, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return SceneResult{}, err
	}
	updated = append(updated, '\n')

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
