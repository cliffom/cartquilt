package project

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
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
	Near         string        `json:"near,omitempty" jsonschema:"Existing scene ID to place this new card near."`
	Direction    string        `json:"direction,omitempty" jsonschema:"Preferred placement direction: left, right, up, or down."`
	World        *Point        `json:"world,omitempty" jsonschema:"Optional initial position on the World map."`
}

type SceneResult struct {
	ActorBatchUndo []ActorChange `json:"actorBatchUndo,omitempty"`
	Snapshot
	SceneID              string `json:"sceneId"`
	RemovedActor         string `json:"removedActor,omitempty"`
	ActorHistoryReplayed bool   `json:"actorHistoryReplayed,omitempty"`
	ActorHistoryCanceled bool   `json:"actorHistoryCanceled,omitempty"`
}

// Retries and no-op saves return an existing revision without staging a
// manifest. Include the same trusted receipts as a fresh read of that revision.
func existingSceneResult(path string, saved Snapshot, sceneID string) SceneResult {
	return SceneResult{Snapshot: WithActorReceipts(path, saved), SceneID: sceneID}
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
			position, err := placeScene(current.Scenes, Scene{Width: input.Width, Height: input.Height}, input.Near, input.Direction)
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
				return existingSceneResult(path, current, id), nil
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
	decoder := manifestDecoder(data)
	if _, err := decoder.ReadToken(); err != nil {
		return nil, err
	}
	var spans []fieldSpan
	for decoder.PeekKind() == '"' {
		key, err := decoder.ReadToken()
		if err != nil {
			return nil, err
		}
		matches := strings.EqualFold(key.String(), field)
		if !matches {
			if err := decoder.SkipValue(); err != nil {
				return nil, err
			}
			continue
		}
		value, err := decoder.ReadValue()
		if err != nil {
			return nil, err
		}
		end := int(decoder.InputOffset())
		spans = append(spans, fieldSpan{end - len(value), end})
	}
	return spans, nil
}

// A bytes.Buffer lets jsontext scan the existing manifest without buffering
// or copying each value. The compatibility options match encoding/json v1.
func manifestDecoder(data []byte) *jsontext.Decoder {
	return jsontext.NewDecoder(bytes.NewBuffer(data), jsontext.AllowDuplicateNames(true), jsontext.AllowInvalidUTF8(true))
}

func manifestArrayEntries(data []byte) ([]json.RawMessage, error) {
	decoder := manifestDecoder(data)
	token, err := decoder.ReadToken()
	if err != nil || token.Kind() == 'n' {
		return nil, err
	}
	if token.Kind() != '[' {
		return nil, fmt.Errorf("expected a manifest array")
	}
	entries := []json.RawMessage{}
	for decoder.PeekKind() != ']' {
		value, err := decoder.ReadValue()
		if err != nil {
			return nil, err
		}
		end := int(decoder.InputOffset())
		entries = append(entries, data[end-len(value):end:end])
	}
	return entries, nil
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
		entries, err = manifestArrayEntries(data[start:end])
		if err != nil {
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
	// Entries are views of validated JSON or values encoded by the edit.
	// Assemble the array directly instead of re-encoding each opaque object.
	size := 4 + 6*len(entries)
	for _, entry := range entries {
		size += max(4, len(entry))
	}
	candidate := make([]byte, 0, len(data)-(end-start)+size+len(field)+5)
	candidate = appendManifestFieldPrefix(candidate, data, field, start, end)
	if entries == nil {
		candidate = append(candidate, "null"...)
	} else {
		candidate = append(candidate, '[')
		for i, entry := range entries {
			if i > 0 {
				candidate = append(candidate, ',')
			}
			candidate = append(candidate, "\n    "...)
			if entry == nil {
				entry = json.RawMessage("null")
			}
			candidate = append(candidate, entry...)
		}
		if len(entries) > 0 {
			candidate = append(candidate, "\n  "...)
		}
		candidate = append(candidate, ']')
	}
	return append(candidate, data[end:]...), id, nil
}

func writeManifest(path, baseRevision string, edit func(string, Project, []byte) ([]byte, string, error)) (SceneResult, error) {
	return commitManifest(path, baseRevision, func(path string, current Project, data []byte) ([]byte, string, error) {
		candidate, id, err := edit(path, current, data)
		if err != nil {
			return nil, "", err
		}
		var formatted bytes.Buffer
		if err := json.Indent(&formatted, candidate, "", "  "); err != nil {
			return nil, "", err
		}
		formatted.WriteByte('\n')
		return formatted.Bytes(), id, nil
	})
}

func commitManifest(path, baseRevision string, edit func(string, Project, []byte) ([]byte, string, error)) (SceneResult, error) {
	return commitManifestWithReceipt(path, baseRevision, nil, edit)
}

func commitManifestWithReceipt(path, baseRevision string, receipt *actorCommit, edit func(string, Project, []byte) ([]byte, string, error)) (SceneResult, error) {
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

	if receipt != nil && receipt.Reverts != "" {
		log := readActorLog(path, current)
		if !slices.ContainsFunc(log.Commits, func(c actorCommit) bool {
			return c.SceneID == receipt.SceneID && c.ID == receipt.Reverts && c.Blocked == ""
		}) {
			return SceneResult{}, ErrActorBatchChanged
		}
	}
	updated, id, err := edit(path, current.Project, bytes.TrimSpace(data))
	if err != nil {
		return SceneResult{}, err
	}

	if updated == nil {
		return existingSceneResult(path, current, id), nil
	}
	next, err := decodeSnapshot(updated)
	if err != nil {
		return SceneResult{}, err
	}
	temp, err := writeCandidate(dir, updated, info.Mode().Perm())
	if err != nil {
		return SceneResult{}, err
	}
	defer os.Remove(temp)
	// Cache failure must not break ordinary saves. A reversal, however, needs
	// its own receipt so that a lost response can be recovered safely.
	next.ActorReceipts, err = stageActorLog(path, temp, current, next, receipt)
	if err != nil && receipt != nil && receipt.Reverts != "" {
		return SceneResult{}, fmt.Errorf("could not record reversal: %w", err)
	}
	// The candidate is already validated. Re-read only the saved byte hash
	// to detect a writer that did not acquire the advisory lock.
	revision, err := manifestDigest(os.Open(path))
	if err != nil {
		return SceneResult{}, err
	}
	if revision != current.Revision {
		return SceneResult{}, ErrStaleRevision
	}
	if err := os.Rename(temp, path); err != nil {
		return SceneResult{}, err
	}
	return SceneResult{Snapshot: next, SceneID: id}, nil
}

func replaceManifestField(data []byte, field string, start, end int, value []byte) []byte {
	candidate := make([]byte, 0, len(data)-(end-start)+len(value)+len(field)+4)
	candidate = appendManifestFieldPrefix(candidate, data, field, start, end)
	candidate = append(candidate, value...)
	return append(candidate, data[end:]...)
}

func setManifestInteger(raw json.RawMessage, key string, value int) (json.RawMessage, error) {
	start, end, _, err := manifestFieldSpan(raw, key)
	if err != nil {
		return nil, err
	}
	return replaceManifestField(raw, key, start, end, []byte(strconv.Itoa(value))), nil
}

func appendManifestFieldPrefix(dst, data []byte, field string, start, end int) []byte {
	dst = append(dst, data[:start]...)
	if start == end {
		if len(bytes.TrimSpace(data[1:start])) > 0 {
			dst = append(dst, ',')
		}
		dst = fmt.Appendf(dst, "%q:", field)
	}
	return dst
}

func manifestDigest(file *os.File, err error) (string, error) {
	if err != nil {
		return "", err
	}
	hash := sha256.New()
	_, readErr := io.Copy(hash, file)
	if err := errors.Join(readErr, file.Close()); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", hash.Sum(nil)), nil
}
