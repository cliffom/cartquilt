package project

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"encoding/json/jsontext"
	jsonv2 "encoding/json/v2"
	"errors"
	"fmt"
	"iter"
	"maps"
	"os"
	"reflect"
	"slices"
	"strings"
)

const (
	starterCourier = "starter:courier"
	courierWidth   = 12
	courierHeight  = 16
)

type PaintedTile struct {
	Tile string `json:"tile"`
	TileArea
}

type TileLayer struct {
	TerrainPlacements []TerrainPlacement `json:"terrainPlacements,omitempty"`
	ID                string             `json:"id"`
	Name              string             `json:"name"`
	Locked            bool               `json:"locked,omitempty"`
	Hidden            bool               `json:"hidden,omitempty"`
	Tiles             []PaintedTile      `json:"tiles"`
}

type ArtworkEdit struct {
	commit                     *actorCommit
	ActorChanges               []ActorChange       `json:"actorChanges,omitempty"`
	Random                     *RandomArtworkBrush `json:"random,omitempty"`
	Terrain                    *TerrainStroke      `json:"terrain,omitempty"`
	Op                         string              `json:"op"`
	LayerID                    string              `json:"layerId,omitempty"`
	AdjacentLayerID            string              `json:"adjacentLayerId,omitempty"`
	Above                      bool                `json:"above,omitempty"`
	Tile                       string              `json:"tile,omitempty"`
	Sprite                     string              `json:"sprite,omitempty"`
	ActorID                    string              `json:"actorId,omitempty"`
	Position                   *Point              `json:"position,omitempty"`
	BrushSize                  *int                `json:"brushSize,omitempty" jsonschema:"Optional width of a paint or erase stroke in scene cells: 1, 3 or 5. Requires positions."`
	Positions                  []Point             `json:"positions,omitempty" jsonschema:"Scene cells at the center of each paint or erase footprint, or non-overlapping top-left origins for paint-stamp or paint-random."`
	Footprint                  *ActorFootprint     `json:"footprint,omitempty"`
	Area                       *TileArea           `json:"area,omitempty"`
	Name                       string              `json:"name,omitempty"`
	ActorRecord                string              `json:"actorRecord,omitempty"`
	ActorIndex                 *int                `json:"actorIndex,omitempty"`
	HistoryWriteID             string              `json:"historyWriteId,omitempty"`
	RemovalWriteID             string              `json:"removalWriteId,omitempty"`
	AcknowledgedGeometryWrites []string            `json:"acknowledgedGeometryWrites,omitempty"`
	restoreLayers              []TileLayer
	advanceRevision            bool
	cancelPendingWrite         bool
}

type RestoreArtworkInput struct {
	BaseRevision      string       `json:"baseRevision"`
	Layers            []TileLayer  `json:"layers,omitempty"`
	Actor             *ArtworkEdit `json:"actor,omitempty"`
	AdvanceRevision   bool         `json:"advanceRevision,omitempty"`
	CancelPendingRedo bool         `json:"cancelPendingRedo,omitempty"`
}

func artworkError(message string) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, message)
}

func validateTileLayers(scene Scene) error {
	layerIDs := make(map[string]bool, len(scene.TileLayers))
	for _, layer := range scene.TileLayers {
		if !idPattern.MatchString(layer.ID) || layerIDs[layer.ID] || strings.TrimSpace(layer.Name) == "" || layer.Tiles == nil {
			return artworkError("invalid tile layer")
		}
		layerIDs[layer.ID] = true
		if len(layer.Tiles) == 0 && len(layer.TerrainPlacements) == 0 {
			continue
		}
		occupied := make([]bool, scene.Width*scene.Height)
		for _, region := range layer.Tiles {
			if !artworkReference("tile", region.Tile) || !region.inBounds(scene) {
				return artworkError("invalid artwork tile region")
			}
			for y := region.Y; y < region.Y+region.Height; y++ {
				for x := region.X; x < region.X+region.Width; x++ {
					i := y*scene.Width + x
					if occupied[i] {
						return artworkError("artwork tile regions overlap within a layer")
					}
					occupied[i] = true
				}
			}
		}
		if err := validateTerrainPlacements(scene, layer); err != nil {
			return err
		}
	}
	return nil
}

// Move the painted portions of the selection together, keeping the rest of each stroke in place.
func moveSelectedTiles(scene Scene, layer TileLayer, edit ArtworkEdit) ([]PaintedTile, error) {
	if layer.Hidden || layer.Locked || edit.Area == nil || edit.Position == nil || !edit.Area.inBounds(scene) {
		return nil, artworkError("select cells inside a visible tile layer")
	}
	source := *edit.Area
	dest := source
	dest.Point = *edit.Position
	if !dest.inBounds(scene) {
		return nil, artworkError("keep the full selection inside the scene")
	}
	outside := dest.subtract(source)
	result := make([]PaintedTile, 0, len(layer.Tiles))
	moved := false
	for _, region := range layer.Tiles {
		for _, area := range outside {
			if region.overlaps(area) {
				return nil, artworkError("the destination overlaps another tile region on this layer")
			}
		}
		if !region.overlaps(source) {
			result = append(result, region)
			continue
		}
		if dest.Point == source.Point {
			return layer.Tiles, nil
		}
		for _, piece := range region.subtract(source) {
			result = append(result, PaintedTile{Tile: region.Tile, TileArea: piece})
		}
		left, top := max(region.X, source.X), max(region.Y, source.Y)
		result = append(result, PaintedTile{Tile: region.Tile, TileArea: TileArea{
			Point:  Point{dest.X + left - source.X, dest.Y + top - source.Y},
			Width:  min(region.X+region.Width, source.X+source.Width) - left,
			Height: min(region.Y+region.Height, source.Y+source.Height) - top,
		}})
		moved = true
	}
	if !moved {
		return nil, artworkError("select at least one painted cell")
	}
	return result, nil
}

// Small edits often leave a matching prefix or suffix. Match the remaining
// records by value because painting can move a replacement to the end of the list.
func newTileRegions(saved, next []PaintedTile) iter.Seq[PaintedTile] {
	for len(saved) > 0 && len(next) > 0 && saved[0] == next[0] {
		saved, next = saved[1:], next[1:]
	}
	for len(saved) > 0 && len(next) > 0 && saved[len(saved)-1] == next[len(next)-1] {
		saved, next = saved[:len(saved)-1], next[:len(next)-1]
	}
	return func(yield func(PaintedTile) bool) {
		if len(saved) == 0 || len(next) == 0 {
			slices.Values(next)(yield)
			return
		}
		unchanged := make(map[PaintedTile]struct{}, len(saved))
		for _, region := range saved {
			unchanged[region] = struct{}{}
		}
		for _, region := range next {
			if _, exists := unchanged[region]; !exists && !yield(region) {
				return
			}
		}
	}
}

// A missing asset can remain in its saved cells on the same layer. New coverage requires a live asset.
func validateNewTileCoverage(path string, current Project, scene Scene, layers []TileLayer, deletedTiles map[string][]PaintedTile) error {
	previous := make(map[string][]PaintedTile, len(scene.TileLayers))
	for _, layer := range scene.TileLayers {
		previous[layer.ID] = layer.Tiles
	}
	resolved := make(map[string]error)
	for _, layer := range layers {
		savedRegions, live := previous[layer.ID]
		if !live {
			savedRegions = deletedTiles[layer.ID]
		}
		var previousCells []string
		for region := range newTileRegions(savedRegions, layer.Tiles) {
			err, checked := resolved[region.Tile]
			if !checked {
				_, err = resolveArtworkAsset(path, current, "tile", region.Tile)
				resolved[region.Tile] = err
			}
			if err == nil {
				continue
			}
			if len(savedRegions) == 0 {
				return err
			}
			if previousCells == nil {
				previousCells = make([]string, scene.Width*scene.Height)
				for _, saved := range savedRegions {
					if !saved.inBounds(scene) {
						continue
					}
					for y := saved.Y; y < saved.Y+saved.Height; y++ {
						for x := saved.X; x < saved.X+saved.Width; x++ {
							previousCells[y*scene.Width+x] = saved.Tile
						}
					}
				}
			}
			for y := region.Y; y < region.Y+region.Height; y++ {
				for x := region.X; x < region.X+region.Width; x++ {
					if previousCells[y*scene.Width+x] != region.Tile {
						return err
					}
				}
			}
		}
	}
	return nil
}

func editTileLayers(path string, current Project, scene Scene, edit ArtworkEdit) ([]TileLayer, error) {
	if edit.Op == "restore-layers" {
		if edit.restoreLayers == nil {
			return nil, artworkError("provide the tile layers to restore")
		}
		candidate := scene
		candidate.TileLayers = edit.restoreLayers
		if err := validateTileLayers(candidate); err != nil {
			return nil, err
		}
		return candidate.TileLayers, nil
	}
	if !validBrushSize(edit.BrushSize) || (edit.BrushSize != nil &&
		((edit.Op != "paint" && edit.Op != "erase") || edit.Positions == nil)) {
		return nil, artworkError("choose a paint or erase stroke size of 1, 3, or 5 scene cells")
	}
	layers := slices.Clone(scene.TileLayers)
	if edit.Op == "add-layer" {
		name := strings.TrimSpace(edit.Name)
		if name == "" {
			return nil, artworkError("enter a tile layer name")
		}
		return append(layers, TileLayer{ID: newObjectID("layer"), Name: name, Tiles: []PaintedTile{}}), nil
	}
	index := slices.IndexFunc(layers, func(layer TileLayer) bool { return layer.ID == edit.LayerID })
	if index < 0 {
		return nil, artworkError("the tile layer no longer exists")
	}
	layer := &layers[index]
	if layer.Locked && (edit.Op == "paint-stamp" || edit.Op == "paint-random" || edit.Op == "paint" || edit.Op == "erase" || edit.Op == "move-tiles" || edit.Op == "move-tile" || edit.Op == "remove-layer") {
		return nil, artworkError("unlock the layer before editing")
	}
	switch edit.Op {
	case "toggle-lock":
		layer.Locked = !layer.Locked
	case "remove-layer":
		return slices.Delete(layers, index, index+1), nil
	case "toggle-layer":
		layer.Hidden = !layer.Hidden
	case "reorder-layer":
		neighbor := slices.IndexFunc(layers, func(layer TileLayer) bool { return layer.ID == edit.AdjacentLayerID })
		if neighbor < 0 || neighbor == index {
			return nil, artworkError("choose another layer in this scene as the drop target")
		}
		if index < neighbor {
			neighbor--
		}
		if edit.Above {
			neighbor++
		}
		moving := *layer
		layers = slices.Delete(layers, index, index+1)
		layers = slices.Insert(layers, neighbor, moving)
	case "raise-layer":
		if index+1 < len(layers) {
			layers[index], layers[index+1] = layers[index+1], layers[index]
		}
	case "lower-layer":
		if index > 0 {
			layers[index], layers[index-1] = layers[index-1], layers[index]
		}
	case "move-tiles":
		tiles, err := moveSelectedTiles(scene, *layer, edit)
		if err != nil {
			return nil, err
		}
		layer.Tiles = tiles
		moveTerrainPlacements(layer, *edit.Area, *edit.Position)
	case "move-tile":
		if edit.Area == nil || edit.Position == nil {
			return nil, artworkError("select a painted tile region and its destination")
		}
		index := slices.IndexFunc(layer.Tiles, func(tile PaintedTile) bool {
			return tile.Tile == edit.Tile && tile.TileArea == *edit.Area
		})
		if index < 0 {
			return nil, artworkError("the selected tile region has changed")
		}
		moved := layer.Tiles[index]
		moved.Point = *edit.Position
		if !moved.inBounds(scene) {
			return nil, artworkError("keep the full tile region inside the scene")
		}
		for i, other := range layer.Tiles {
			if i != index && moved.overlaps(other.TileArea) {
				return nil, artworkError("the destination overlaps another tile region on this layer")
			}
		}
		layer.Tiles = slices.Clone(layer.Tiles)
		layer.Tiles[index] = moved
		moveTerrainPlacements(layer, *edit.Area, *edit.Position)
	case "paint-terrain":
		if edit.Terrain == nil {
			return nil, artworkError("provide a terrain stroke")
		}
		result, err := paintTerrain(path, current, scene, *layer, *edit.Terrain)
		if err != nil {
			return nil, err
		}
		*layer = result.Layer
	case "paint-random":
		if err := paintRandomArtwork(path, current, scene, layer, edit); err != nil {
			return nil, err
		}
	case "paint-stamp":
		if err := paintArtworkStamps(path, current, scene, layer, edit); err != nil {
			return nil, err
		}
	case "paint", "erase":
		if edit.Positions != nil {
			if edit.Area != nil || edit.Position != nil {
				return nil, artworkError("provide either the artwork rectangle or stroke centers")
			}
		} else if edit.Area == nil || !edit.Area.inBounds(scene) {
			return nil, artworkError("keep the artwork rectangle inside the scene")
		}
		if layer.Hidden {
			return nil, artworkError("show the tile layer before editing it")
		}
		if edit.Op == "paint" {
			if _, err := resolveArtworkAsset(path, current, "tile", edit.Tile); err != nil {
				return nil, err
			}
		}
		if edit.Positions != nil {
			if err := paintArtworkStroke(scene, layer, edit); err != nil {
				return nil, err
			}
			break
		}
		area := *edit.Area
		if edit.Op == "paint" {
			covered := 0
			for _, region := range layer.Tiles {
				if region.Tile == edit.Tile {
					covered += region.overlapTiles(area)
				}
			}
			if covered == area.Width*area.Height {
				return layers, nil
			}
		}
		tiles := make([]PaintedTile, 0, len(layer.Tiles)+1)
		for _, region := range layer.Tiles {
			for _, piece := range region.subtract(area) {
				tiles = append(tiles, PaintedTile{Tile: region.Tile, TileArea: piece})
			}
		}
		if edit.Op == "paint" {
			tiles = append(tiles, PaintedTile{Tile: edit.Tile, TileArea: area})
		}
		layer.Tiles = tiles
	default:
		return nil, artworkError("unknown artwork operation")
	}
	switch edit.Op {
	case "paint", "erase", "paint-stamp", "paint-random":
		pruneTerrainPlacements(scene, layer)
	}
	return layers, nil
}

func paintArtworkStamps(path string, current Project, scene Scene, layer *TileLayer, edit ArtworkEdit) error {
	asset, ok := findImportedArtwork(current, edit.Tile)
	positions := edit.Positions
	if edit.Position != nil && positions == nil {
		positions = []Point{*edit.Position}
	}
	if !ok || asset.Tiled == nil || len(positions) == 0 || (edit.Position != nil && edit.Positions != nil) {
		return artworkError("choose an imported Tiled stamp and provide either position or positions")
	}
	for _, tile := range asset.Tiled.Cells {
		if _, err := resolveArtworkAsset(path, current, "tile", tile); err != nil {
			return err
		}
	}

	return paintStampStroke(scene, layer, positions, *asset.Tiled, func(Point) []string {
		return asset.Tiled.Cells
	})
}

func paintStampStroke(scene Scene, layer *TileLayer, positions []Point, stamp TiledStamp, cellsAt func(Point) []string) error {
	if layer.Hidden {
		return artworkError("show the tile layer before editing it")
	}
	if len(positions) > (scene.Width*scene.Height)/(stamp.Width*stamp.Height) {
		return artworkError("the stamp stroke contains too many positions for the scene")
	}
	covered := make(map[Point]bool, len(positions)*stamp.Width*stamp.Height)
	for _, p := range positions {
		area := TileArea{p, stamp.Width, stamp.Height}
		if !area.inBounds(scene) {
			return artworkError("keep the full pattern inside the scene")
		}
		for y := p.Y; y < p.Y+stamp.Height; y++ {
			for x := p.X; x < p.X+stamp.Width; x++ {
				cell := Point{x, y}
				if covered[cell] {
					return artworkError("stamp positions must not overlap")
				}
				covered[cell] = true
			}
		}
	}

	var tiles []PaintedTile
	if len(positions) == 1 {
		area := TileArea{positions[0], stamp.Width, stamp.Height}
		tiles = make([]PaintedTile, 0, len(layer.Tiles)+len(stamp.Cells))
		for _, region := range layer.Tiles {
			for _, piece := range region.subtract(area) {
				tiles = append(tiles, PaintedTile{Tile: region.Tile, TileArea: piece})
			}
		}
	} else {
		tiles = withoutArtworkCells(layer.Tiles, func(x, y int) bool { return covered[Point{x, y}] })
	}
	if stamp.Width == 2 && stamp.Height == 2 {
		layer.TerrainPlacements = slices.DeleteFunc(slices.Clone(layer.TerrainPlacements), func(placement TerrainPlacement) bool {
			size := placement.area().Width
			for i := range placement.Cells {
				if covered[Point{placement.X + i%size, placement.Y + i/size}] {
					return true
				}
			}
			return false
		})
	}
	for _, p := range positions {
		cells := cellsAt(p)
		for i, tile := range cells {
			tiles = append(tiles, PaintedTile{Tile: tile, TileArea: TileArea{
				Point: Point{X: p.X + i%stamp.Width, Y: p.Y + i/stamp.Width}, Width: 1, Height: 1,
			}})
		}
		if stamp.Width == 2 && stamp.Height == 2 {
			layer.TerrainPlacements = append(layer.TerrainPlacements, TerrainPlacement{p, "", cells})
		}
	}
	layer.Tiles = tiles
	return nil
}

func editSceneActors(path string, current Project, scene Scene, saved json.RawMessage, edit ArtworkEdit, receipt *actorHistoryReceipt) ([]byte, error) {
	var actors []json.RawMessage
	if err := json.Unmarshal(saved, &actors); err != nil {
		return nil, err
	}
	if edit.Op == "place-sprite" {
		if edit.Area == nil || edit.Area.Width != 1 || edit.Area.Height != 1 || !edit.Area.inBounds(scene) {
			return nil, artworkError("place the sprite on one tile")
		}
		asset, err := resolveArtworkAsset(path, current, "sprite", edit.Sprite)
		if err != nil {
			return nil, err
		}
		position := Point{edit.Area.X * pixelsPerTile, edit.Area.Y * pixelsPerTile}
		if !spriteFits(scene, position, asset.Width, asset.Height) {
			return nil, artworkError("the sprite needs room for its full image inside the scene")
		}
		id := edit.ActorID
		if id == "" {
			id = newObjectID("actor")
		} else if !idPattern.MatchString(id) || slices.ContainsFunc(scene.Actors, func(actor Actor) bool { return actor.ID == id }) {
			return nil, artworkError("provide a unique actor ID")
		}
		actor := Actor{ID: id, Name: asset.Name, Sprite: asset.ID, Width: asset.Width, Height: asset.Height, Point: position}
		raw, _ := json.Marshal(actor)
		raw, err = setActorInsertionReceipt(raw, receipt)
		if err != nil {
			return nil, err
		}
		return json.Marshal(append(actors, raw))
	}
	if edit.Op == "restore-actor" {
		record := json.RawMessage(edit.ActorRecord)
		if edit.ActorIndex == nil || *edit.ActorIndex < 0 || *edit.ActorIndex > len(actors) ||
			!json.Valid(record) {
			return nil, artworkError("provide the actor record and its original position in the actor list")
		}
		// The opaque record may contain a receipt for a previous insertion of this actor.
		record, err := setActorInsertionReceipt(record, receipt)
		if err != nil {
			return nil, err
		}
		return json.Marshal(slices.Insert(actors, *edit.ActorIndex, record))
	}
	index := slices.IndexFunc(scene.Actors, func(actor Actor) bool { return actor.ID == edit.ActorID })
	if index < 0 {
		return nil, artworkError("the actor no longer exists")
	}
	if edit.Op == "remove-actor" {
		return json.Marshal(slices.Delete(actors, index, index+1))
	}
	actor := scene.Actors[index]
	if edit.Position == nil || !spriteFits(scene, *edit.Position, actor.Width, actor.Height) {
		return nil, artworkError("keep the full sprite inside the scene")
	}
	// A batch inverse guards the complete opaque actor record. Re-encoding
	// unchanged geometry through a map would reorder keys and drop extensions.
	// Tracked geometry writes still record their history at the scene level.
	if actor.Point == *edit.Position && (edit.Op == "move-actor" || reflect.DeepEqual(actor.Footprint, edit.Footprint)) {
		return saved, nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(actors[index], &fields); err != nil {
		return nil, err
	}
	if edit.Op == "edit-actor" {
		if !edit.Footprint.valid() {
			return nil, artworkError("provide valid pixel offsets and positive footprint dimensions")
		}
		if edit.Footprint == nil {
			delete(fields, "footprint")
		} else {
			fields["footprint"], _ = json.Marshal(edit.Footprint)
		}
	}
	fields["x"], _ = json.Marshal(edit.Position.X)
	fields["y"], _ = json.Marshal(edit.Position.Y)
	actors[index], _ = json.Marshal(fields)
	return json.Marshal(actors)
}

func spriteFits(scene Scene, pos Point, width, height int) bool {
	return pos.X >= 0 && pos.Y >= 0 &&
		pos.X <= scene.Width*pixelsPerTile-width && pos.Y <= scene.Height*pixelsPerTile-height
}

// Keep recent receipts in the scene so a retried history write can recover its
// exact inverse after a disconnect, even if a different scene edit saved since.
const actorHistoryReceiptLimit = 32

type actorHistoryReceipt struct {
	ActorBatchUndo []ActorChange `json:"actorBatchUndo,omitempty"`
	ID             string        `json:"id"`
	Operation      string        `json:"operation"`
	RemovedActor   string        `json:"removedActor,omitempty"`
	Canceled       bool          `json:"canceled,omitempty"`
}

const actorInsertionReceiptKey = "actorInsertionReceipt"
const actorGeometryReceiptsKey = "actorGeometryReceipts"
const actorRemovalReceiptsKey = "actorRemovalReceipts"
const deletedTileLayerTilesKey = "deletedTileLayerTiles"

// Keep only the last saved coverage of a layer while its ID is absent. Restoring
// that coverage may reuse missing assets, but new cells still need a live asset.
func recordDeletedTileLayers(fields map[string]json.RawMessage, before, after []TileLayer, deleted map[string][]PaintedTile) error {
	live := make(map[string]bool, len(after))
	for _, layer := range after {
		live[layer.ID] = true
		delete(deleted, layer.ID)
	}
	for _, layer := range before {
		if !live[layer.ID] && len(layer.Tiles) > 0 {
			deleted[layer.ID] = layer.Tiles
		}
	}
	if len(deleted) == 0 {
		delete(fields, deletedTileLayerTilesKey)
		return nil
	}
	var err error
	fields[deletedTileLayerTilesKey], err = json.Marshal(deleted)
	return err
}

var ErrActorRemovalChanged = errors.New("A different removal is in effect for this actor. The saved scene was kept.")

func setActorInsertionReceipt(record json.RawMessage, receipt *actorHistoryReceipt) (json.RawMessage, error) {
	decoder := manifestDecoder(record)
	start, err := decoder.ReadToken()
	if err != nil || start.Kind() != '{' {
		return nil, artworkError("provide a valid actor record")
	}
	// Keep member order because legacy names that differ only in case are
	// decoded in order. A sorted map can silently change the actor's values.
	updated := make(json.RawMessage, 1, len(record))
	updated[0] = '{'
	tracked := false
	for decoder.PeekKind() != '}' {
		key, err := decoder.ReadToken()
		if err != nil {
			return nil, err
		}
		name := key.String()
		value, err := decoder.ReadValue()
		if err != nil {
			return nil, err
		}
		if name == actorInsertionReceiptKey {
			tracked = true
			continue
		}
		if len(updated) > 1 {
			updated = append(updated, ',')
		}
		encoded, _ := json.Marshal(name)
		updated = append(updated, encoded...)
		updated = append(updated, ':')
		updated = append(updated, value...)
	}
	updated = append(updated, '}')
	if receipt != nil {
		value, err := json.Marshal(receipt)
		if err != nil {
			return nil, err
		}
		end := len(updated) - 1
		return replaceManifestField(updated, actorInsertionReceiptKey, end, end, value), nil
	}
	if !tracked {
		return record, nil
	}
	return updated, nil
}

// Keep the last tracked removal for each absent actor, including its opaque undo record.
// Reinserting the ID retires the receipt because that removal is no longer in effect.
func setActorRemovalReceipt(fields map[string]json.RawMessage, actorID string, receipt *actorHistoryReceipt) error {
	raw := fields[actorRemovalReceiptsKey]
	if actorID == "" || (receipt == nil && len(raw) == 0) {
		return nil
	}
	receipts := make(map[string]actorHistoryReceipt)
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &receipts); err != nil {
			return err
		}
		if receipts == nil {
			receipts = make(map[string]actorHistoryReceipt)
		}
	}
	if receipt == nil {
		delete(receipts, actorID)
	} else {
		receipts[actorID] = *receipt
	}
	if len(receipts) == 0 {
		delete(fields, actorRemovalReceiptsKey)
		return nil
	}
	var err error
	fields[actorRemovalReceiptsKey], err = json.Marshal(receipts)
	return err
}

// A committed geometry write stays recoverable until its editor confirms the
// receipt in a later write, even if the actor is edited or removed meanwhile.
func recordActorGeometryReceipt(fields map[string]json.RawMessage, edit ArtworkEdit, operation string) error {
	receipts := make(map[string]string)
	if raw := fields[actorGeometryReceiptsKey]; len(raw) > 0 {
		if err := json.Unmarshal(raw, &receipts); err != nil {
			return err
		}
		if receipts == nil {
			receipts = make(map[string]string)
		}
	}
	for _, id := range edit.AcknowledgedGeometryWrites {
		delete(receipts, id)
	}
	receipts[edit.HistoryWriteID] = operation
	fields[actorGeometryReceiptsKey], _ = json.Marshal(receipts)
	return nil
}

func replayActorHistory(path, sceneID string, edit ArtworkEdit, operation string) (SceneResult, bool, error) {
	writeID := edit.HistoryWriteID
	data, err := os.ReadFile(path)
	if err != nil {
		return SceneResult{}, false, err
	}
	var manifest struct {
		Scenes []struct {
			ID       string                         `json:"id"`
			Receipts []actorHistoryReceipt          `json:"actorHistoryReceipts"`
			Removals map[string]actorHistoryReceipt `json:"actorRemovalReceipts"`
			Geometry map[string]string              `json:"actorGeometryReceipts"`
			Actors   []struct {
				Insertion actorHistoryReceipt `json:"actorInsertionReceipt"`
			} `json:"actors"`
		} `json:"scenes"`
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		return SceneResult{}, false, err
	}
	for _, scene := range manifest.Scenes {
		if scene.ID != sceneID {
			continue
		}
		var receipt actorHistoryReceipt
		if index := slices.IndexFunc(scene.Receipts, func(candidate actorHistoryReceipt) bool { return candidate.ID == writeID }); index >= 0 {
			receipt = scene.Receipts[index]
		} else if geometry, found := scene.Geometry[writeID]; found {
			receipt = actorHistoryReceipt{ID: writeID, Operation: geometry}
		} else if edit.Op == "remove-actor" {
			if removal := scene.Removals[edit.ActorID]; removal.ID == writeID {
				receipt = removal
			}
		} else {
			// An insertion remains recoverable while its actor is live after log rollover.
			for _, actor := range scene.Actors {
				if actor.Insertion.ID == writeID {
					receipt = actor.Insertion
					break
				}
			}
		}
		if receipt.ID == "" {
			break
		}
		if receipt.Operation != operation {
			return SceneResult{}, true, artworkError("this actor history write ID was used for another operation")
		}
		current, err := decodeSnapshot(data)
		if err != nil {
			return SceneResult{}, true, err
		}
		result := existingSceneResult(path, current, sceneID)
		result.RemovedActor, result.ActorBatchUndo = receipt.RemovedActor, receipt.ActorBatchUndo
		result.ActorHistoryReplayed, result.ActorHistoryCanceled = true, receipt.Canceled
		return result, true, nil
	}
	return SceneResult{}, false, nil
}

// Decode the scene's field names while borrowing its existing opaque values.
func artworkSceneFields(data []byte) (map[string]json.RawMessage, error) {
	decoder := manifestDecoder(data)
	start, err := decoder.ReadToken()
	if err != nil || start.Kind() != '{' {
		return nil, artworkError("expected a saved scene object")
	}
	fields := make(map[string]json.RawMessage)
	for decoder.PeekKind() != '}' {
		token, err := decoder.ReadToken()
		if err != nil {
			return nil, err
		}
		key := token.String()
		value, err := decoder.ReadValue()
		if err != nil {
			return nil, err
		}
		end := int(decoder.InputOffset())
		fields[key] = data[end-len(value) : end : end]
	}
	return fields, nil
}

func encodeArtworkScene(fields map[string]json.RawMessage) []byte {
	keys := slices.Sorted(maps.Keys(fields))
	size := 16
	for _, key := range keys {
		size += len(key) + len(fields[key]) + 12
	}
	data := make([]byte, 0, size)
	data = append(data, '{')
	for i, key := range keys {
		if i > 0 {
			data = append(data, ',')
		}
		data = append(data, "\n      "...)
		name, _ := json.Marshal(key)
		data = append(data, name...)
		data = append(data, ": "...)
		data = append(data, fields[key]...)
	}
	return append(data, "\n    }"...)
}

func applyArtwork(path, id, revision string, edit ArtworkEdit) (SceneResult, error) {
	if edit.RemovalWriteID != "" && (edit.Op != "restore-actor" || len(edit.RemovalWriteID) > 64 || !idPattern.MatchString(edit.RemovalWriteID)) {
		return SceneResult{}, artworkError("provide a valid removal write ID when restoring an actor")
	}
	if len(edit.AcknowledgedGeometryWrites) > 0 && (edit.Op != "edit-actor" || edit.HistoryWriteID == "") {
		return SceneResult{}, artworkError("acknowledge receipts with a tracked actor geometry write")
	}
	var operation string
	if edit.HistoryWriteID != "" {
		if (edit.Op != "place-sprite" && edit.Op != "remove-actor" && edit.Op != "restore-actor" && edit.Op != "edit-actor" && edit.Op != "edit-actors") ||
			len(edit.HistoryWriteID) > 64 || !idPattern.MatchString(edit.HistoryWriteID) {
			return SceneResult{}, artworkError("provide a valid actor history write ID")
		}
		data, err := json.Marshal(edit)
		if err != nil {
			return SceneResult{}, err
		}
		operation = fmt.Sprintf("%x", sha256.Sum256(data))
		if result, found, err := replayActorHistory(path, id, edit, operation); found || err != nil {
			return result, err
		}
	}
	var removedActor string
	var actorBatchUndo []ActorChange
	var unchanged bool
	editScenes := func(path string, current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.Scenes, func(scene Scene) bool { return scene.ID == id })
		if index < 0 {
			return nil, "", ErrSceneNotFound
		}
		scene := current.Scenes[index]
		fields, err := artworkSceneFields(entries[index])
		if err != nil {
			return nil, "", err
		}
		switch edit.Op {
		case "edit-actors":
			fields["actors"], actorBatchUndo, err = editActorBatch(path, current, scene, fields["actors"], edit.ActorChanges)
			if err != nil {
				return nil, "", err
			}
			if edit.commit != nil {
				edit.commit.Inverse = actorBatchUndo
			}
			if len(actorBatchUndo) == 0 && edit.HistoryWriteID == "" {
				unchanged = true
				return entries, id, nil
			}
		case "place-sprite", "remove-actor", "move-actor", "edit-actor", "restore-actor":
			if edit.cancelPendingWrite {
				break
			}
			var insertion *actorHistoryReceipt
			if operation != "" && (edit.Op == "place-sprite" || edit.Op == "restore-actor") {
				insertion = &actorHistoryReceipt{ID: edit.HistoryWriteID, Operation: operation}
			}
			actors, err := editSceneActors(path, current, scene, fields["actors"], edit, insertion)
			if err != nil {
				return nil, "", err
			}
			switch edit.Op {
			case "edit-actor":
				if operation != "" {
					if err := recordActorGeometryReceipt(fields, edit, operation); err != nil {
						return nil, "", err
					}
				}
			case "remove-actor":
				var previous []json.RawMessage
				if err := json.Unmarshal(fields["actors"], &previous); err != nil {
					return nil, "", err
				}
				index := slices.IndexFunc(scene.Actors, func(actor Actor) bool { return actor.ID == edit.ActorID })
				// Keep the record opaque to the browser so unknown numeric fields retain their precision.
				removedActor = string(previous[index])
				var receipt *actorHistoryReceipt
				if operation != "" {
					receipt = &actorHistoryReceipt{ID: edit.HistoryWriteID, Operation: operation, RemovedActor: removedActor}
				}
				if err := setActorRemovalReceipt(fields, edit.ActorID, receipt); err != nil {
					return nil, "", err
				}
			case "place-sprite":
				if err := setActorRemovalReceipt(fields, edit.ActorID, nil); err != nil {
					return nil, "", err
				}
			case "restore-actor":
				var actor struct {
					ID string `json:"id"`
				}
				if err := json.Unmarshal([]byte(edit.ActorRecord), &actor); err != nil {
					return nil, "", err
				}
				if edit.RemovalWriteID != "" {
					var receipts map[string]actorHistoryReceipt
					if raw := fields[actorRemovalReceiptsKey]; len(raw) > 0 {
						if err := json.Unmarshal(raw, &receipts); err != nil {
							return nil, "", err
						}
					}
					receipt := receipts[actor.ID]
					if receipt.ID != edit.RemovalWriteID || receipt.RemovedActor != edit.ActorRecord {
						return nil, "", ErrActorRemovalChanged
					}
				}
				if err := setActorRemovalReceipt(fields, actor.ID, nil); err != nil {
					return nil, "", err
				}
			}
			fields["actors"] = actors
		default:
			layers, err := editTileLayers(path, current, scene, edit)
			if err != nil {
				return nil, "", err
			}
			if edit.Op == "paint-terrain" && slices.EqualFunc(layers, scene.TileLayers, func(a, b TileLayer) bool {
				return slices.Equal(a.Tiles, b.Tiles) && slices.EqualFunc(a.TerrainPlacements, b.TerrainPlacements, func(a, b TerrainPlacement) bool {
					return a.Point == b.Point && a.SetID == b.SetID && slices.Equal(a.Cells, b.Cells)
				})
			}) {
				unchanged = true
				return entries, id, nil
			}
			var deletedTiles map[string][]PaintedTile
			if raw := fields[deletedTileLayerTilesKey]; len(raw) > 0 {
				if err := json.Unmarshal(raw, &deletedTiles); err != nil {
					return nil, "", err
				}
			}
			if deletedTiles == nil {
				deletedTiles = make(map[string][]PaintedTile)
			}
			if edit.Op == "restore-layers" {
				if err := validateNewTileCoverage(path, current, scene, layers, deletedTiles); err != nil {
					return nil, "", err
				}
			}
			if err := recordDeletedTileLayers(fields, scene.TileLayers, layers, deletedTiles); err != nil {
				return nil, "", err
			}
			var encoded bytes.Buffer
			encoded.Grow(len(fields["tileLayers"]))
			if err := jsonv2.MarshalWrite(&encoded, layers, json.DefaultOptionsV1(),
				jsontext.Multiline(true), jsontext.WithIndent("  "), jsontext.WithIndentPrefix("      ")); err != nil {
				return nil, "", err
			}
			fields["tileLayers"] = bytes.TrimSuffix(encoded.Bytes(), []byte("\n"))
		}
		if edit.advanceRevision {
			// Restoring the same content must not revive a stale revision.
			fields["artworkWriteID"], _ = json.Marshal(newObjectID("artwork-write"))
		}
		if edit.HistoryWriteID != "" {
			var receipts []actorHistoryReceipt
			if raw := fields["actorHistoryReceipts"]; len(raw) > 0 {
				if err := json.Unmarshal(raw, &receipts); err != nil {
					return nil, "", err
				}
			}
			receipts = append(receipts, actorHistoryReceipt{
				ID: edit.HistoryWriteID, Operation: operation, RemovedActor: removedActor, ActorBatchUndo: actorBatchUndo, Canceled: edit.cancelPendingWrite,
			})
			receipts = receipts[max(0, len(receipts)-actorHistoryReceiptLimit):]
			fields["actorHistoryReceipts"], _ = json.Marshal(receipts)
		}
		entries[index] = encodeArtworkScene(fields)
		return entries, id, nil
	}
	result, err := commitManifestWithReceipt(path, revision, edit.commit, func(path string, current Project, data []byte) ([]byte, string, error) {
		candidate, id, err := editManifestArray(current, data, "scenes", func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
			return editScenes(path, current, entries)
		})
		if err != nil || unchanged {
			return nil, id, err
		}
		return append(candidate, '\n'), id, nil
	})
	if edit.HistoryWriteID != "" && errors.Is(err, ErrStaleRevision) {
		// The first request may have committed between the receipt read and the write.
		if replay, found, replayErr := replayActorHistory(path, id, edit, operation); found || replayErr != nil {
			return replay, replayErr
		}
	}
	result.RemovedActor = removedActor
	result.ActorBatchUndo = actorBatchUndo
	result.ActorHistoryCanceled = edit.cancelPendingWrite && err == nil
	return result, err
}

func RestoreArtwork(path, id string, input RestoreArtworkInput) (SceneResult, error) {
	if !idPattern.MatchString(id) || input.BaseRevision == "" {
		return SceneResult{}, artworkError("provide a scene and project revision")
	}
	if input.Actor != nil && input.Actor.Op == "restore-actor" && input.Layers == nil && !input.AdvanceRevision {
		edit := *input.Actor
		if input.CancelPendingRedo && edit.HistoryWriteID == "" {
			return SceneResult{}, artworkError("provide the pending redo write ID")
		}
		edit.cancelPendingWrite = input.CancelPendingRedo
		return applyArtwork(path, id, input.BaseRevision, edit)
	}
	if input.Actor == nil && input.Layers != nil && !input.CancelPendingRedo {
		return applyArtwork(path, id, input.BaseRevision, ArtworkEdit{Op: "restore-layers", restoreLayers: input.Layers, advanceRevision: input.AdvanceRevision})
	}
	return SceneResult{}, artworkError("provide tile layers or an actor to restore")
}
