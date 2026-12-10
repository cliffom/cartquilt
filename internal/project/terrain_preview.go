package project

import (
	"context"
	"maps"
	"slices"
)

// TerrainSplice addresses the original list. Splices are sorted and never
// overlap, so indices do not change as earlier splices are applied.
type TerrainSplice[T any] struct {
	At     int `json:"at"`
	Delete int `json:"delete,omitempty"`
	Insert []T `json:"insert,omitempty"`
}

type TerrainLayerPatch struct {
	Tiles      []TerrainSplice[PaintedTile]      `json:"tiles,omitempty"`
	Placements []TerrainSplice[TerrainPlacement] `json:"placements,omitempty"`
}

type TerrainLayerDraft struct {
	Name   string `json:"name"`
	Hidden bool   `json:"hidden,omitempty"`
	Locked bool   `json:"locked,omitempty"`
	TerrainLayerPatch
}

type TerrainPatchPreview struct {
	Changed bool               `json:"changed"`
	Patch   *TerrainLayerPatch `json:"patch,omitempty"`
}

func applyTerrainSplices[T any](base []T, splices []TerrainSplice[T], limit int) ([]T, error) {
	if len(splices) == 0 {
		return base, nil
	}
	end, count := 0, len(base)
	for i, splice := range splices {
		if splice.At < end || splice.At > len(base) || splice.Delete < 0 ||
			splice.Delete > len(base)-splice.At ||
			(i > 0 && splice.At == splices[i-1].At) ||
			(splice.Delete == 0 && len(splice.Insert) == 0) {
			return nil, artworkError("invalid terrain draft patch")
		}
		end = splice.At + splice.Delete
		count += len(splice.Insert) - splice.Delete
	}
	if count > limit {
		return nil, artworkError("terrain draft has too many entries")
	}
	result := make([]T, 0, count)
	end = 0
	for _, splice := range splices {
		result = append(result, base[end:splice.At]...)
		result = append(result, splice.Insert...)
		end = splice.At + splice.Delete
	}
	return append(result, base[end:]...), nil
}

type terrainLayerIndex struct {
	layer      TileLayer
	width      int
	tiles      []int32
	placements []int32
}

func indexTerrainLayer(scene Scene, layer TileLayer) terrainLayerIndex {
	index := terrainLayerIndex{layer: layer, width: scene.Width}
	if len(layer.Tiles) != 0 {
		index.tiles = make([]int32, scene.Width*scene.Height)
		for i, tile := range layer.Tiles {
			index.fill(index.tiles, tile.TileArea, int32(i+1))
		}
	}
	if len(layer.TerrainPlacements) != 0 {
		index.placements = make([]int32, scene.Width*scene.Height)
		for i, placement := range layer.TerrainPlacements {
			index.fill(index.placements, placement.area(), int32(i+1))
		}
	}
	return index
}

func (index terrainLayerIndex) fill(grid []int32, area TileArea, value int32) {
	for y := area.Y; y < area.Y+area.Height; y++ {
		for x := area.X; x < area.X+area.Width; x++ {
			grid[y*index.width+x] = value
		}
	}
}

func (index terrainLayerIndex) tileAt(p Point) string {
	if len(index.tiles) != 0 {
		if i := index.tiles[p.Y*index.width+p.X]; i != 0 {
			return index.layer.Tiles[i-1].Tile
		}
	}
	return ""
}

func (index terrainLayerIndex) placementAt(p Point, size int) (TerrainPlacement, bool) {
	if len(index.placements) != 0 {
		if i := index.placements[p.Y*index.width+p.X]; i != 0 {
			placement := index.layer.TerrainPlacements[i-1]
			if placement.Point == p && placement.area().Width == size {
				return placement, true
			}
		}
	}
	return TerrainPlacement{}, false
}

// PreparedTerrainPreview is immutable and reusable for all strokes against one
// saved revision and one working draft.
type PreparedTerrainPreview struct {
	saved Saved
	scene Scene
	index terrainLayerIndex
}

func PrepareTerrainPreview(saved Saved, sceneID, layerID string, draft *TerrainLayerDraft) (*PreparedTerrainPreview, error) {
	sceneIndex := slices.IndexFunc(saved.Project.Scenes, func(scene Scene) bool { return scene.ID == sceneID })
	if sceneIndex < 0 {
		return nil, ErrSceneNotFound
	}
	scene := saved.Project.Scenes[sceneIndex]
	layer := TileLayer{ID: layerID, Tiles: []PaintedTile{}}
	layerIndex := slices.IndexFunc(scene.TileLayers, func(layer TileLayer) bool { return layer.ID == layerID })
	if layerIndex >= 0 {
		layer = scene.TileLayers[layerIndex]
	} else if draft == nil {
		return nil, artworkError("choose an artwork layer")
	}
	if draft != nil {
		layer.Name, layer.Hidden, layer.Locked = draft.Name, draft.Hidden, draft.Locked
		limit := scene.Width * scene.Height
		var err error
		layer.Tiles, err = applyTerrainSplices(layer.Tiles, draft.Tiles, limit)
		if err != nil {
			return nil, err
		}
		layer.TerrainPlacements, err = applyTerrainSplices(layer.TerrainPlacements, draft.Placements, limit)
		if err != nil {
			return nil, err
		}
		candidate := scene
		candidate.TileLayers = []TileLayer{layer}
		if err := validateTileLayers(candidate); err != nil {
			return nil, err
		}
	}
	return &PreparedTerrainPreview{saved: saved, scene: scene, index: indexTerrainLayer(scene, layer)}, nil
}

func (preview *PreparedTerrainPreview) Stroke(ctx context.Context, stroke TerrainStroke) (TerrainPatchPreview, error) {
	match, err := matchTerrain(ctx, preview.saved.Path, preview.saved.Project, preview.scene, preview.index, stroke)
	if err != nil || len(match.changes) == 0 {
		return TerrainPatchPreview{}, err
	}
	if err := ctx.Err(); err != nil {
		return TerrainPatchPreview{}, err
	}
	patch := preview.index.patch(match)
	return TerrainPatchPreview{Changed: true, Patch: &patch}, nil
}

func (index terrainLayerIndex) patch(match terrainMatch) TerrainLayerPatch {
	size := match.set.Size
	tiles, placements := make(map[int]bool), make(map[int]bool)
	for _, p := range match.positions {
		_, changed := match.changes[p]
		if !changed {
			continue
		}
		for y := p.Y; y < p.Y+size; y++ {
			for x := p.X; x < p.X+size; x++ {
				cell := y*index.width + x
				if len(index.tiles) > 0 && index.tiles[cell] != 0 {
					tiles[int(index.tiles[cell])-1] = true
				}
				if len(index.placements) > 0 && index.placements[cell] != 0 {
					placements[int(index.placements[cell])-1] = true
				}
			}
		}
	}
	var added TileLayer
	match.appendTiles(&added)
	patch := TerrainLayerPatch{}
	for _, i := range slices.Sorted(maps.Keys(tiles)) {
		region := index.layer.Tiles[i]
		var insert []PaintedTile
		if region.Width != 1 || region.Height != 1 {
			insert = withoutArtworkCells(index.layer.Tiles[i:i+1], match.cuts)
		}
		patch.Tiles = appendTerrainRemoval(patch.Tiles, i, insert)
	}
	for _, i := range slices.Sorted(maps.Keys(placements)) {
		patch.Placements = appendTerrainRemoval(patch.Placements, i, nil)
	}
	if len(added.Tiles) != 0 {
		patch.Tiles = append(patch.Tiles, TerrainSplice[PaintedTile]{At: len(index.layer.Tiles), Insert: added.Tiles})
	}
	if len(added.TerrainPlacements) != 0 {
		patch.Placements = append(patch.Placements, TerrainSplice[TerrainPlacement]{At: len(index.layer.TerrainPlacements), Insert: added.TerrainPlacements})
	}
	return patch
}

// Adjacent removals share one splice. This also keeps dense erases compact.
func appendTerrainRemoval[T any](splices []TerrainSplice[T], i int, insert []T) []TerrainSplice[T] {
	if len(insert) == 0 && len(splices) > 0 {
		last := &splices[len(splices)-1]
		if last.At+last.Delete == i {
			last.Delete++
			return splices
		}
	}
	return append(splices, TerrainSplice[T]{At: i, Delete: 1, Insert: insert})
}

// TerrainReview carries a compact desktop patch and the region affected by the
// matched stroke. The full MCP layer is also the exact layer committed on accept.
type TerrainReview struct {
	LayerID        string   `json:"layerId"`
	Bounds         TileArea `json:"bounds"`
	Focus          Point    `json:"focus"`
	RequiredImages []string `json:"requiredImages,omitempty"`
	TerrainPatchPreview
}

func PrepareTerrainReview(saved Saved, sceneID, revision, layerID string, stroke TerrainStroke) (TerrainPreview, TerrainReview, func() (string, error), error) {
	if saved.Revision != revision {
		return TerrainPreview{}, TerrainReview{}, nil, ErrStaleRevision
	}
	prepared, err := PrepareTerrainPreview(saved, sceneID, layerID, nil)
	if err != nil {
		return TerrainPreview{}, TerrainReview{}, nil, err
	}
	match, err := matchTerrain(context.Background(), saved.Path, saved.Project, prepared.scene, prepared.index, stroke)
	if err != nil {
		return TerrainPreview{}, TerrainReview{}, nil, err
	}
	layer := prepared.index.layer
	if len(match.changes) == 0 {
		return TerrainPreview{Layer: layer}, TerrainReview{}, nil, nil
	}
	size := match.set.Size
	left, top := prepared.scene.Width, prepared.scene.Height
	right, bottom := 0, 0
	var focus Point
	focused := false
	required := make(map[string]bool)
	for _, p := range match.positions {
		variant, changed := match.changes[p]
		if !changed {
			continue
		}
		if !focused {
			focus, focused = p, true
		}
		if variant != nil {
			for _, id := range variant.stamp.Cells {
				required[id] = true
			}
		}
		left, top = min(left, p.X), min(top, p.Y)
		right, bottom = max(right, p.X+size), max(bottom, p.Y+size)
	}
	patch := prepared.index.patch(match)
	review := TerrainReview{
		LayerID: layerID, Bounds: TileArea{Point{left, top}, right - left, bottom - top}, Focus: focus,
		TerrainPatchPreview: TerrainPatchPreview{Changed: true, Patch: &patch},
		RequiredImages:      slices.Sorted(maps.Keys(required)),
	}
	layer = replaceTerrainTiles(prepared.scene, layer, match)
	layers := slices.Clone(prepared.scene.TileLayers)
	i := slices.IndexFunc(layers, func(layer TileLayer) bool { return layer.ID == layerID })
	layers[i] = layer
	return TerrainPreview{Layer: layer, Changed: true}, review, func() (string, error) {
		next, err := RestoreArtwork(saved.Path, sceneID, RestoreArtworkInput{BaseRevision: saved.Revision, Layers: layers})
		return next.Revision, err
	}, nil
}
