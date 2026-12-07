package project

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"unicode"
)

type GridCell struct {
	Terrain   string `json:"terrain,omitempty"`
	Collision string `json:"collision,omitempty"`
	Marker    string `json:"marker,omitempty"`
	Label     string `json:"label,omitempty"`
}

type TileGrid struct {
	Rows   []string            `json:"rows" jsonschema:"One Unicode character per tile, one string per row."`
	Legend map[string]GridCell `json:"legend" jsonschema:"Maps each used character to terrain, collision, and/or a marker. An empty object is an empty cell."`
}

type GridImportInput struct {
	BaseRevision string   `json:"baseRevision"`
	Grid         TileGrid `json:"grid"`
}

func gridBlockout(scene Scene, grid TileGrid) (Blockout, error) {
	layer := Blockout{Profile: scene.sceneType()}
	if len(grid.Rows) != scene.Height {
		return layer, blockoutError("scene %s requires %d grid rows, got %d", scene.ID, scene.Height, len(grid.Rows))
	}
	legend := make(map[rune]GridCell, len(grid.Legend))
	for key, cell := range grid.Legend {
		symbol := []rune(key)
		valid, _ := elementKind(cell.Marker)
		if len(symbol) != 1 || unicode.IsControl(symbol[0]) ||
			(cell.Terrain != "" && !terrainKind(cell.Terrain)) ||
			(cell.Collision != "" && !collisionOverrideKind(cell.Collision)) ||
			(cell.Marker != "" && !valid) || (cell.Label != "" && cell.Marker == "") {
			return layer, blockoutError("invalid grid legend entry %q", key)
		}
		legend[symbol[0]] = cell
	}
	for y, row := range grid.Rows {
		cells := []rune(row)
		if len(cells) != scene.Width {
			return layer, blockoutError("row %d requires %d tiles, got %d", y+1, scene.Width, len(cells))
		}
		for x, symbol := range cells {
			cell, ok := legend[symbol]
			if !ok {
				return layer, blockoutError("unknown grid symbol %q at tile %d,%d", symbol, x, y)
			}
			if cell.Marker != "" {
				if len(layer.Elements) == maxBlockoutEntries {
					return layer, blockoutError("too many markers at tile %d,%d", x, y)
				}
				layer.Elements = append(layer.Elements, BlockoutElement{
					ID: fmt.Sprintf("grid-%d-%d", x, y), Kind: cell.Marker, Label: cell.Label,
					TileArea: TileArea{Point{x, y}, 1, 1},
				})
			}
			layer.Terrain = appendGridCell(layer.Terrain, x, y, cell.Terrain)
			layer.CollisionOverrides = appendGridCell(layer.CollisionOverrides, x, y, cell.Collision)
		}
	}
	layer.Terrain = mergeBlockoutRegions(layer.Terrain, true)
	layer.CollisionOverrides = mergeBlockoutRegions(layer.CollisionOverrides, true)
	return layer, validateBlockout(scene, layer)
}

func appendGridCell(regions []BlockoutRegion, x, y int, kind string) []BlockoutRegion {
	if kind == "" {
		return regions
	}
	if len(regions) != 0 {
		last := &regions[len(regions)-1]
		if last.Y == y && last.X+last.Width == x && last.Kind == kind {
			last.Width++
			return regions
		}
	}
	return append(regions, BlockoutRegion{Kind: kind, TileArea: TileArea{Point{x, y}, 1, 1}})
}

func ImportGrid(path, sceneID string, input GridImportInput) (SceneResult, error) {
	if input.BaseRevision == "" {
		return SceneResult{}, blockoutError("the current project revision is required")
	}
	return writeBlockout(path, sceneID, input.BaseRevision, false, func(scene Scene) (Blockout, error) {
		return gridBlockout(scene, input.Grid)
	})
}

type SceneDefinition struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Width     int        `json:"width"`
	Height    int        `json:"height"`
	SceneType string     `json:"sceneType,omitempty"`
	World     *Point     `json:"world,omitempty"`
	Near      string     `json:"near,omitempty"`
	Direction string     `json:"direction,omitempty"`
	Blockout  *Blockout  `json:"blockout,omitempty"`
	Grid      *TileGrid  `json:"grid,omitempty"`
	Entrances []Entrance `json:"entrances,omitempty"`
	Exits     []Exit     `json:"exits,omitempty"`
}

type SceneBatchInput struct {
	BaseRevision             string                     `json:"baseRevision"`
	Scenes                   []SceneDefinition          `json:"scenes" jsonschema:"1 to 100 new scenes with stable IDs. Exits may reference new or saved scenes."`
	ExistingSceneConnections []ExistingSceneConnections `json:"existingSceneConnections,omitempty" jsonschema:"Append endpoints with new stable IDs to saved scenes. Use one entry per saved scene."`
}

type ExistingSceneConnections struct {
	SceneID   string     `json:"sceneId"`
	Entrances []Entrance `json:"entrances,omitempty"`
	Exits     []Exit     `json:"exits,omitempty"`
}

const batchReceiptKey = "sceneBatchReceipt"

func CreateSceneBatch(path string, input SceneBatchInput) (SceneResult, error) {
	if input.BaseRevision == "" || len(input.Scenes) == 0 || len(input.Scenes) > 100 {
		return SceneResult{}, blockoutError("provide a base revision and 1 to 100 scene definitions")
	}
	payload, err := json.Marshal(input)
	if err != nil {
		return SceneResult{}, err
	}
	receipt := fmt.Sprintf("%x", sha256.Sum256(payload))
	first := input.Scenes[0].ID
	result, err := writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		if err := attachBatchConnections(&current, entries, input.ExistingSceneConnections); err != nil {
			return nil, "", err
		}
		scenes, err := prepareSceneBatch(current, input.Scenes)
		if err != nil {
			return nil, "", err
		}
		for _, scene := range scenes {
			entry, err := json.Marshal(struct {
				Scene
				Receipt string `json:"sceneBatchReceipt"`
			}{scene, receipt})
			if err != nil {
				return nil, "", err
			}
			entries = append(entries, entry)
		}
		return entries, first, nil
	})
	if !errors.Is(err, ErrStaleRevision) {
		return result, err
	}
	// Read receipts and the returned snapshot from the same immutable manifest.
	data, loadErr := os.ReadFile(path)
	if loadErr != nil {
		return result, loadErr
	}
	saved, loadErr := decodeSnapshot(data)
	if loadErr != nil {
		return result, loadErr
	}
	var recorded struct {
		Scenes []struct {
			ID      string `json:"id"`
			Receipt string `json:"sceneBatchReceipt"`
		} `json:"scenes"`
	}
	if decodeErr := json.Unmarshal(data, &recorded); decodeErr != nil {
		return result, decodeErr
	}
	found := 0
	for _, scene := range recorded.Scenes {
		if scene.Receipt == receipt {
			found++
		}
	}
	if found == len(input.Scenes) && input.connectionsStillSaved(saved.Project) {
		return SceneResult{Snapshot: saved, SceneID: first}, nil
	}
	return result, err
}

// A receipt proves the batch committed. An attachment retry also requires
// that subsequent edits have preserved its endpoints in both sets of rooms.
func (input SceneBatchInput) connectionsStillSaved(current Project) bool {
	if len(input.ExistingSceneConnections) == 0 {
		return true
	}
	contains := func(id string, entrances []Entrance, exits []Exit) bool {
		index := sceneIndex(current, id)
		if index < 0 {
			return false
		}
		scene := current.Scenes[index]
		for _, entrance := range entrances {
			if !slices.Contains(scene.Entrances, entrance) {
				return false
			}
		}
		for _, exit := range exits {
			if !slices.Contains(scene.Exits, exit) {
				return false
			}
		}
		return true
	}
	for _, addition := range input.ExistingSceneConnections {
		if !contains(addition.SceneID, addition.Entrances, addition.Exits) {
			return false
		}
	}
	for _, definition := range input.Scenes {
		if !contains(definition.ID, definition.Entrances, definition.Exits) {
			return false
		}
	}
	return true
}

func attachBatchConnections(current *Project, entries []json.RawMessage, additions []ExistingSceneConnections) error {
	seen := make(map[string]bool, len(additions))
	for _, addition := range additions {
		index := sceneIndex(*current, addition.SceneID)
		if index < 0 {
			return blockoutError("unknown saved scene %q", addition.SceneID)
		}
		if seen[addition.SceneID] || len(addition.Entrances)+len(addition.Exits) == 0 {
			return blockoutError("provide endpoints in one entry for saved scene %q", addition.SceneID)
		}
		seen[addition.SceneID] = true
		if err := appendBatchEndpoints(&current.Scenes[index], addition.Entrances, addition.Exits); err != nil {
			return fmt.Errorf("scene %q: %w", addition.SceneID, err)
		}
		entry, err := appendConnections(entries[index], "entrances", addition.Entrances)
		if err != nil {
			return err
		}
		entries[index], err = appendConnections(entry, "exits", addition.Exits)
		if err != nil {
			return err
		}
	}
	return nil
}

func prepareSceneBatch(current Project, definitions []SceneDefinition) ([]Scene, error) {
	scenes := make([]Scene, 0, len(definitions))
	ids := make(map[string]bool, len(current.Scenes)+len(definitions))
	for _, scene := range current.Scenes {
		ids[scene.ID] = true
	}
	for _, def := range definitions {
		scene, err := batchScene(def)
		if err != nil {
			return nil, fmt.Errorf("scene %q: %w", def.ID, err)
		}
		if ids[def.ID] {
			return nil, blockoutError("scene ID %q already exists", def.ID)
		}
		ids[def.ID] = true
		scenes = append(scenes, scene)
	}
	if err := validateConnections(Project{Scenes: append(append([]Scene{}, current.Scenes...), scenes...)}); err != nil {
		return nil, blockoutError("%s", err)
	}
	placed := append([]Scene{}, current.Scenes...)
	for index, def := range definitions {
		if def.World != nil {
			placed = append(placed, scenes[index])
		}
	}
	var pending []int
	positioned := make(map[string]bool, len(ids))
	for _, scene := range placed {
		positioned[scene.ID] = true
	}
	for index, def := range definitions {
		if def.World == nil {
			if !validDirection(def.Direction) || (def.Direction != "" && def.Near == "") {
				return nil, blockoutError("scene %q: use left, right, up or down with a nearby scene ID", def.ID)
			}
			if def.Near != "" && !ids[def.Near] {
				return nil, blockoutError("scene %q: unknown nearby scene %q", def.ID, def.Near)
			}
			pending = append(pending, index)
		}
	}
	for len(pending) != 0 {
		var deferred []int
		for _, index := range pending {
			scene, def := &scenes[index], definitions[index]
			near := def.Near
			if near != "" && !positioned[near] {
				deferred = append(deferred, index)
				continue
			}
			if near == "" {
				near = placedNeighbor(*scene, placed)
			}
			position, err := placeScene(placed, *scene, near, def.Direction)
			if err != nil {
				return nil, fmt.Errorf("scene %q: %w", def.ID, err)
			}
			scene.World = position
			placed = append(placed, *scene)
			positioned[scene.ID] = true
		}
		if len(deferred) == len(pending) {
			return nil, blockoutError("scene %q: circular nearby scene reference", definitions[deferred[0]].ID)
		}
		pending = deferred
	}
	return scenes, nil
}

func batchScene(def SceneDefinition) (Scene, error) {
	scene := Scene{
		ID: def.ID, Name: strings.TrimSpace(def.Name), Width: def.Width, Height: def.Height,
		Actors: []Actor{},
	}
	if !idPattern.MatchString(scene.ID) || scene.Name == "" || !validSceneDimensions(scene.Width, scene.Height) {
		return Scene{}, blockoutError("provide a unique stable ID, name, and dimensions from %d to %d tiles", minSceneTiles, maxSceneTiles)
	}
	if def.World != nil {
		if !validWorldPosition(def.World) {
			return Scene{}, blockoutError("enter a valid World position")
		}
		scene.World = *def.World
	}
	if def.Blockout != nil && def.Grid != nil {
		return Scene{}, blockoutError("choose either a blockout or a grid")
	}
	scene.Blockout = def.Blockout
	if scene.Blockout == nil {
		profile := def.SceneType
		if profile == "" {
			profile = DefaultMovementProfile
		}
		scene.Blockout = &Blockout{Profile: profile}
	} else if def.SceneType != "" && def.SceneType != scene.Blockout.Profile {
		return Scene{}, blockoutError("sceneType and blockout profile must match")
	}
	if def.Grid != nil {
		layer, err := gridBlockout(scene, *def.Grid)
		if err != nil {
			return Scene{}, err
		}
		scene.Blockout = &layer
	}
	if err := validateBlockout(scene, *scene.Blockout); err != nil {
		return Scene{}, err
	}
	if err := appendBatchEndpoints(&scene, def.Entrances, def.Exits); err != nil {
		return Scene{}, err
	}
	return scene, nil
}

// Validate additions against saved and earlier new geometry. Validate IDs,
// facing and destinations once all rooms and endpoints have been assembled.
func appendBatchEndpoints(scene *Scene, entrances []Entrance, exits []Exit) error {
	scene.Entrances = slices.Clip(scene.Entrances)
	scene.Exits = slices.Clip(scene.Exits)
	for _, entrance := range entrances {
		if err := validatePlacement(*scene, "entrance", "", entrance.area()); err != nil {
			return fmt.Errorf("entrance %q: %w", entrance.ID, err)
		}
		scene.Entrances = append(scene.Entrances, entrance)
	}
	for _, exit := range exits {
		if err := validatePlacement(*scene, "exit", "", exit.area()); err != nil {
			return fmt.Errorf("exit %q: %w", exit.ID, err)
		}
		scene.Exits = append(scene.Exits, exit)
	}
	return nil
}
