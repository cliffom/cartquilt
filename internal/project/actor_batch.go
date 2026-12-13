package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"image/png"
	"slices"
)

// ActorChange describes one actor mutation in an atomic scene edit. Record and
// Index preserve the full saved actor and its draw order when undoing removal.
type ActorChange struct {
	Op           string `json:"op" jsonschema:"move, remove, insert, or restore"`
	ActorID      string `json:"actorId"`
	Position     *Point `json:"position,omitempty"`
	Actor        *Actor `json:"actor,omitempty"`
	PreserveSize bool   `json:"preserveSize,omitempty" jsonschema:"For copied actors, keep their display size while validating that the sprite image exists."`
	Record       string `json:"record,omitempty"`
	Index        *int   `json:"index,omitempty"`
	Expected     string `json:"expected,omitempty"`
}

var ErrActorBatchChanged = errors.New("A sprite changed since this edit. The saved scene was kept.")

func editActorBatch(path string, project Project, scene Scene, saved json.RawMessage, changes []ActorChange) ([]byte, []ActorChange, error) {
	var records []json.RawMessage
	if err := json.Unmarshal(saved, &records); err != nil {
		return nil, nil, err
	}
	if len(changes) == 0 {
		return nil, nil, artworkError("provide at least one actor change")
	}
	actors := slices.Clone(scene.Actors)
	seen := make(map[string]bool, len(changes))
	inverse := make([]ActorChange, 0, len(changes))
	for _, change := range changes {
		id := change.ActorID
		if !idPattern.MatchString(id) || seen[id] {
			return nil, nil, artworkError("provide a unique ID for each changed actor")
		}
		seen[id] = true
		index := slices.IndexFunc(actors, func(actor Actor) bool { return actor.ID == id })
		if change.Expected != "" {
			var expected, current bytes.Buffer
			if index < 0 || json.Compact(&expected, []byte(change.Expected)) != nil ||
				json.Compact(&current, records[index]) != nil || !bytes.Equal(expected.Bytes(), current.Bytes()) {
				return nil, nil, ErrActorBatchChanged
			}
		}
		switch change.Op {
		case "move", "remove":
			if index < 0 {
				return nil, nil, artworkError("the actor no longer exists")
			}
			if change.Op == "remove" {
				inverse = append(inverse, ActorChange{Op: "restore", ActorID: id, Record: string(records[index]), Index: &index})
				records = slices.Delete(records, index, index+1)
				actors = slices.Delete(actors, index, index+1)
				continue
			}
			actor := actors[index]
			if change.Position == nil || !spriteFits(scene, *change.Position, actor.Width, actor.Height) {
				return nil, nil, artworkError("keep the full sprite inside the scene")
			}
			if actor.Point == *change.Position {
				continue
			}
			record, err := setActorRecordPosition(records[index], *change.Position)
			if err != nil {
				return nil, nil, err
			}
			records[index] = record
			inverse = append(inverse, ActorChange{Op: "move", ActorID: id, Position: &actor.Point, Expected: savedActorExpectation(record)})
		case "insert", "restore":
			if index >= 0 {
				return nil, nil, artworkError("the actor ID already exists")
			}
			var actor Actor
			var record json.RawMessage
			at := len(actors)
			if change.Index != nil {
				at = *change.Index
				if at < 0 || at > len(actors) {
					return nil, nil, artworkError("provide a valid position in the actor draw order")
				}
			}
			if change.Op == "insert" {
				if change.Actor == nil {
					return nil, nil, artworkError("provide the copied actor")
				}
				actor = *change.Actor
				record, _ = json.Marshal(actor)
			} else {
				record = json.RawMessage(change.Record)
				if change.Index == nil || json.Unmarshal(record, &actor) != nil {
					return nil, nil, artworkError("provide the saved actor and its original draw order")
				}
				var err error
				record, err = setActorInsertionReceipt(record, nil)
				if err != nil {
					return nil, nil, err
				}
				if change.Position != nil && actor.Point != *change.Position {
					record, err = setActorRecordPosition(record, *change.Position)
					if err != nil {
						return nil, nil, err
					}
				}
				actor = Actor{}
				if err := json.Unmarshal(record, &actor); err != nil {
					return nil, nil, err
				}
			}
			if actor.ID != id || !spriteFits(scene, actor.Point, actor.Width, actor.Height) {
				return nil, nil, artworkError("provide a matching actor ID and keep the full sprite inside the scene")
			}
			if err := validateActorSprite(path, project, actor, change.Op == "restore" || change.PreserveSize); err != nil {
				return nil, nil, err
			}
			records = slices.Insert(records, at, record)
			actors = slices.Insert(actors, at, actor)
			inverse = append(inverse, ActorChange{Op: "remove", ActorID: id, Expected: savedActorExpectation(record)})
		default:
			return nil, nil, artworkError("choose move, remove, insert, or restore")
		}
	}
	slices.Reverse(inverse)
	data, err := json.Marshal(records)
	return data, inverse, err
}

// Match the HTML escaping json.Marshal applies to raw array elements on save.
// The guard still compares all opaque fields and their original ordering.
func savedActorExpectation(record json.RawMessage) string {
	var encoded bytes.Buffer
	json.HTMLEscape(&encoded, record)
	return encoded.String()
}

func setActorRecordPosition(record json.RawMessage, position Point) (json.RawMessage, error) {
	// Replacing values in place keeps unrelated members in the order Go decoded them.
	record, err := setManifestInteger(bytes.TrimSpace(record), "x", position.X)
	if err != nil {
		return nil, err
	}
	return setManifestInteger(record, "y", position.Y)
}

func validateActorSprite(path string, project Project, actor Actor, preserveSize bool) error {
	var width, height int
	if assetPattern.MatchString(actor.Sprite) {
		// Existing actors can reference a PNG next to the manifest.
		file, err := openProjectPNG(path, "", actor.Sprite)
		if err != nil {
			return artworkError("the artwork file is unavailable")
		}
		defer file.Close()
		config, err := png.DecodeConfig(file)
		if err != nil {
			return artworkError("use a valid PNG for a sprite")
		}
		width, height = config.Width, config.Height
	} else {
		asset, err := resolveArtworkAsset(path, project, "sprite", actor.Sprite)
		if err != nil {
			return err
		}
		width, height = asset.Width, asset.Height
	}
	if !preserveSize && (actor.Width != width || actor.Height != height) {
		return artworkError("the actor dimensions must match the sprite image")
	}
	return nil
}
