package project

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

const (
	DefaultMovementProfile = "top-down"
	maxBlockoutEdits       = 128
	maxBlockoutEntries     = 4096
)

type BlockoutRegion struct {
	Kind string `json:"kind"`
	TileArea
}

type BlockoutElement struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Label string `json:"label,omitempty"`
	TileArea
}

type Blockout struct {
	Profile            string            `json:"profile"`
	Terrain            []BlockoutRegion  `json:"terrain,omitempty"`
	Elements           []BlockoutElement `json:"elements,omitempty"`
	CollisionOverrides []BlockoutRegion  `json:"collisionOverrides,omitempty"`
}

type BlockoutEdit struct {
	Op      string    `json:"op" jsonschema:"paint, erase, paint-override, erase-override, place, remove, erase-elements, or profile"`
	Kind    string    `json:"kind,omitempty" jsonschema:"Terrain kind, open or blocked override, or element kind"`
	Area    *TileArea `json:"area,omitempty" jsonschema:"Zero-based scene-local tile rectangle for paint, erase, override, or place"`
	ID      string    `json:"id,omitempty" jsonschema:"Saved element ID to remove or update"`
	Label   *string   `json:"label,omitempty" jsonschema:"Element label. Omit to preserve an existing label or pass an empty string to clear it."`
	Profile string    `json:"profile,omitempty" jsonschema:"Scene type: logo, platformer, or top-down"`
}

type BlockoutPreview struct {
	Revision string   `json:"revision"`
	SceneID  string   `json:"sceneId"`
	Blockout Blockout `json:"blockout"`
}

func terrainKind(kind string) bool {
	switch kind {
	case "walkable", "blocked", "one-way", "water", "pit", "hazard", "climb":
		return true
	}
	return false
}

func elementKind(kind string) (valid, point bool) {
	switch kind {
	case "enemy", "reward", "discoverable", "player-spawn", "checkpoint", "boss-entrance", "stage-exit", "note":
		return true, true
	case "patrol", "flying-approach", "detour", "boss-arena", "section", "camera":
		return true, false
	}
	return false, false
}

func blockoutError(message string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, fmt.Sprintf(message, args...))
}

func validSceneType(profile string) bool {
	return profile == DefaultMovementProfile || profile == "platformer" || profile == "logo"
}

func (scene Scene) sceneType() string {
	if scene.Blockout == nil {
		return DefaultMovementProfile
	}
	return scene.Blockout.Profile
}

func validateBlockout(scene Scene, layer Blockout) error {
	if !validSceneType(layer.Profile) {
		return blockoutError("choose a logo, platformer, or top-down scene type")
	}
	if err := validateBlockoutRegions(scene, layer.Terrain, "terrain", terrainKind); err != nil {
		return err
	}
	if err := validateBlockoutRegions(scene, layer.CollisionOverrides, "collision override", collisionOverrideKind); err != nil {
		return err
	}
	if len(layer.Elements) > maxBlockoutEntries {
		return blockoutError("a blockout supports up to %d elements", maxBlockoutEntries)
	}
	ids := make(map[string]bool, len(layer.Elements))
	hasSpawn := false
	for _, element := range layer.Elements {
		valid, point := elementKind(element.Kind)
		if !valid || !element.inBounds(scene) || !idPattern.MatchString(element.ID) || ids[element.ID] ||
			(point && (element.Width != 1 || element.Height != 1)) {
			return blockoutError("invalid blockout element %q", element.Kind)
		}
		if element.Kind == "player-spawn" {
			if hasSpawn {
				return blockoutError("a scene can have one player spawn")
			}
			hasSpawn = true
		}
		ids[element.ID] = true
	}
	return nil
}

func collisionOverrideKind(kind string) bool {
	return kind == "open" || kind == "blocked"
}

func validateBlockoutRegions(scene Scene, regions []BlockoutRegion, name string, validKind func(string) bool) error {
	if len(regions) > maxBlockoutEntries {
		return blockoutError("a blockout supports up to %d %s regions", maxBlockoutEntries, name)
	}
	if len(regions) == 0 {
		return nil
	}
	occupied := make([]bool, scene.Width*scene.Height)
	for _, region := range regions {
		if !validKind(region.Kind) || !region.inBounds(scene) {
			return blockoutError("invalid %s region %q", name, region.Kind)
		}
		for y := region.Y; y < region.Y+region.Height; y++ {
			for x := region.X; x < region.X+region.Width; x++ {
				i := y*scene.Width + x
				if occupied[i] {
					return blockoutError("%s regions overlap at tile %d,%d", name, x, y)
				}
				occupied[i] = true
			}
		}
	}
	return nil
}

func changedBlockout(scene Scene, revision string, edits []BlockoutEdit) (Blockout, error) {
	if len(edits) == 0 || len(edits) > maxBlockoutEdits {
		return Blockout{}, blockoutError("provide between 1 and %d blockout edits", maxBlockoutEdits)
	}
	layer := Blockout{Profile: DefaultMovementProfile}
	if scene.Blockout != nil {
		layer = *scene.Blockout
		layer.Terrain = slices.Clone(layer.Terrain)
		layer.Elements = slices.Clone(layer.Elements)
	}
	for index, edit := range edits {
		if err := editBlockout(scene, &layer, edit, revision, index); err != nil {
			return Blockout{}, fmt.Errorf("blockout edit %d: %w", index+1, err)
		}
		if len(layer.Terrain) > maxBlockoutEntries || len(layer.CollisionOverrides) > maxBlockoutEntries || len(layer.Elements) > maxBlockoutEntries {
			return Blockout{}, blockoutError("reduce the number of blockout regions or elements")
		}
	}
	return layer, validateBlockout(scene, layer)
}

func editBlockout(scene Scene, layer *Blockout, edit BlockoutEdit, revision string, editIndex int) error {
	switch edit.Op {
	case "profile":
		if !validSceneType(edit.Profile) {
			return blockoutError("choose a logo, platformer, or top-down scene type")
		}
		layer.Profile = edit.Profile
		return nil
	case "remove":
		index := slices.IndexFunc(layer.Elements, func(element BlockoutElement) bool { return element.ID == edit.ID })
		if index < 0 {
			return blockoutError("blockout element %q no longer exists", edit.ID)
		}
		layer.Elements = slices.Delete(layer.Elements, index, index+1)
		return nil
	case "paint", "erase", "paint-override", "erase-override", "place", "erase-elements":
		if edit.Area == nil || !edit.Area.inBounds(scene) {
			return blockoutError("keep the tile rectangle inside the scene")
		}
	default:
		return blockoutError("unknown blockout operation %q", edit.Op)
	}
	area := *edit.Area
	switch edit.Op {
	case "place":
		valid, point := elementKind(edit.Kind)
		if !valid || (point && (area.Width != 1 || area.Height != 1)) {
			return blockoutError("use a valid element kind and place point markers on one tile")
		}
		index := -1
		if edit.ID != "" {
			index = slices.IndexFunc(layer.Elements, func(element BlockoutElement) bool { return element.ID == edit.ID })
			if index < 0 {
				return blockoutError("blockout element %q no longer exists", edit.ID)
			}
		} else if edit.Kind == "player-spawn" {
			index = slices.IndexFunc(layer.Elements, func(element BlockoutElement) bool { return element.Kind == edit.Kind })
		}
		entry := BlockoutElement{Kind: edit.Kind, TileArea: area}
		if index >= 0 {
			entry.ID = layer.Elements[index].ID
			entry.Label = layer.Elements[index].Label
		}
		if edit.Label != nil {
			entry.Label = strings.TrimSpace(*edit.Label)
		}
		if index >= 0 {
			layer.Elements[index] = entry
		} else {
			// Preview and apply share the same revision and normalized placement.
			// The edit index distinguishes identical placements in a single batch.
			key, err := json.Marshal([]any{revision, scene.ID, editIndex, entry})
			if err != nil {
				return err
			}
			digest := sha256.Sum256(key)
			entry.ID = fmt.Sprintf("element-%x", digest[:objectIDBytes])
			layer.Elements = append(layer.Elements, entry)
		}
	case "erase-elements":
		layer.Elements = slices.DeleteFunc(layer.Elements, func(element BlockoutElement) bool { return element.overlaps(area) })
	case "paint", "erase":
		if edit.Op == "paint" && !terrainKind(edit.Kind) {
			return blockoutError("unknown terrain kind %q", edit.Kind)
		}
		layer.Terrain = paintBlockoutRegions(layer.Terrain, area, edit.Kind, edit.Op == "erase")
	case "paint-override", "erase-override":
		if layer.Profile != DefaultMovementProfile && layer.Profile != "platformer" {
			return blockoutError("choose top-down or platformer to edit collision overrides")
		}
		if edit.Op == "paint-override" && !collisionOverrideKind(edit.Kind) {
			return blockoutError("unknown collision override kind %q", edit.Kind)
		}
		layer.CollisionOverrides = paintBlockoutRegions(layer.CollisionOverrides, area, edit.Kind, edit.Op == "erase-override")
	}
	return nil
}

func paintBlockoutRegions(regions []BlockoutRegion, area TileArea, kind string, erase bool) []BlockoutRegion {
	if erase {
		if !slices.ContainsFunc(regions, func(region BlockoutRegion) bool { return region.overlaps(area) }) {
			return regions
		}
	} else {
		covered := 0
		for _, region := range regions {
			if region.Kind == kind {
				covered += region.overlapTiles(area)
			}
		}
		if covered == area.Width*area.Height {
			return regions
		}
	}
	updated := make([]BlockoutRegion, 0, len(regions)+1)
	for _, region := range regions {
		for _, piece := range region.subtract(area) {
			updated = append(updated, BlockoutRegion{region.Kind, piece})
		}
	}
	if !erase {
		updated = append(updated, BlockoutRegion{kind, area})
	}
	return mergeBlockoutRegions(mergeBlockoutRegions(updated, false), true)
}

// Merge adjacent regions of the same kind that share a full edge.
func mergeBlockoutRegions(regions []BlockoutRegion, vertical bool) []BlockoutRegion {
	axes := func(r BlockoutRegion) (line, span, start, length int) {
		if vertical {
			return r.X, r.Width, r.Y, r.Height
		}
		return r.Y, r.Height, r.X, r.Width
	}
	slices.SortFunc(regions, func(a, b BlockoutRegion) int {
		if kind := strings.Compare(a.Kind, b.Kind); kind != 0 {
			return kind
		}
		lineA, spanA, startA, _ := axes(a)
		lineB, spanB, startB, _ := axes(b)
		if lineA != lineB {
			return lineA - lineB
		}
		if spanA != spanB {
			return spanA - spanB
		}
		return startA - startB
	})
	merged := regions[:0]
	for _, region := range regions {
		if len(merged) > 0 {
			last := &merged[len(merged)-1]
			line, span, start, _ := axes(region)
			prevLine, prevSpan, prevStart, prevLength := axes(*last)
			if region.Kind == last.Kind && line == prevLine && span == prevSpan && start == prevStart+prevLength {
				if vertical {
					last.Height += region.Height
				} else {
					last.Width += region.Width
				}
				continue
			}
		}
		merged = append(merged, region)
	}
	return merged
}

func PreviewBlockout(path, sceneID, revision string, edits []BlockoutEdit) (BlockoutPreview, error) {
	snapshot, err := Load(path)
	if err != nil {
		return BlockoutPreview{}, err
	}
	if snapshot.Revision != revision {
		return BlockoutPreview{}, ErrStaleRevision
	}
	for _, scene := range snapshot.Project.Scenes {
		if scene.ID == sceneID {
			blockout, err := changedBlockout(scene, revision, edits)
			return BlockoutPreview{snapshot.Revision, sceneID, blockout}, err
		}
	}
	return BlockoutPreview{}, ErrSceneNotFound
}

func applyBlockout(path, sceneID, revision string, edits []BlockoutEdit) (SceneResult, error) {
	return writeBlockout(path, sceneID, revision, false, func(scene Scene) (Blockout, error) {
		return changedBlockout(scene, revision, edits)
	})
}

type RestoreBlockoutInput struct {
	BaseRevision    string    `json:"baseRevision"`
	Blockout        *Blockout `json:"blockout"`
	AdvanceRevision bool      `json:"advanceRevision,omitempty"`
}

func PreviewBlockoutRestore(saved Saved, sceneID string, input RestoreBlockoutInput) (BlockoutPreview, error) {
	if saved.Revision != input.BaseRevision {
		return BlockoutPreview{}, ErrStaleRevision
	}
	if input.Blockout == nil {
		return BlockoutPreview{}, blockoutError("a blockout is required")
	}
	for _, scene := range saved.Project.Scenes {
		if scene.ID == sceneID {
			return BlockoutPreview{saved.Revision, sceneID, *input.Blockout}, validateBlockout(scene, *input.Blockout)
		}
	}
	return BlockoutPreview{}, ErrSceneNotFound
}

func RestoreBlockout(path, sceneID string, input RestoreBlockoutInput) (SceneResult, error) {
	if !idPattern.MatchString(sceneID) || input.BaseRevision == "" || input.Blockout == nil {
		return SceneResult{}, blockoutError("a scene ID, current revision, and blockout are required")
	}
	return writeBlockout(path, sceneID, input.BaseRevision, input.AdvanceRevision, func(scene Scene) (Blockout, error) {
		layer := *input.Blockout
		return layer, validateBlockout(scene, layer)
	})
}

func writeBlockout(path, sceneID, revision string, advanceRevision bool, update func(Scene) (Blockout, error)) (SceneResult, error) {
	return writeScenes(path, revision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		for index, scene := range current.Scenes {
			if scene.ID != sceneID {
				continue
			}
			layer, err := update(scene)
			if err != nil {
				return nil, "", err
			}
			var fields map[string]json.RawMessage
			if err := json.Unmarshal(entries[index], &fields); err != nil {
				return nil, "", err
			}
			fields["blockout"], err = json.Marshal(layer)
			if err != nil {
				return nil, "", err
			}
			if advanceRevision {
				// Restoring earlier terrain must not revive a revision that a delayed request can still use.
				fields["blockoutWriteID"], err = json.Marshal(newObjectID("blockout-write"))
				if err != nil {
					return nil, "", err
				}
			}
			entries[index], err = json.Marshal(fields)
			return entries, sceneID, err
		}
		return nil, "", ErrSceneNotFound
	})
}
