package project

import (
	"context"
	"fmt"
	"slices"
	"sort"
)

type TerrainStroke struct {
	SetID     string       `json:"setId"`
	Color     int          `json:"color" jsonschema:"One-based terrain color index. Use 0 to erase terrain."`
	BrushSize *int         `json:"brushSize,omitempty" jsonschema:"Optional freehand width in terrain stamps: 1, 3 or 5. Defaults to 1."`
	Cells     []Point      `json:"cells,omitempty" jsonschema:"Freehand coordinates on the 8×8 scene grid."`
	Area      *TileArea    `json:"area,omitempty" jsonschema:"Rectangle on the 8×8 scene grid. Includes every terrain stamp touched by the rectangle."`
	Fill      *TerrainFill `json:"fill,omitempty" jsonschema:"Four-way contiguous fill of empty cells or recognized terrain in the selected set."`
	Selection *TileArea    `json:"selection,omitempty" jsonschema:"Fill eligible terrain stamps entirely inside this 8×8 scene-cell rectangle."`
}

type TerrainFill struct {
	Seed   *Point    `json:"seed" jsonschema:"Starting cell on the 8×8 scene grid."`
	Bounds *TileArea `json:"bounds,omitempty" jsonschema:"Optional 8×8 scene-cell rectangle containing the fill."`
}

func (stroke TerrainStroke) positions(scene Scene, size int) ([]Point, error) {
	if area := stroke.Area; area != nil {
		if !area.inBounds(scene) {
			return nil, terrainAt(area.Point, "Terrain rectangle is outside the scene")
		}
		left, top := area.X/size*size, area.Y/size*size
		right, bottom := area.X+area.Width, area.Y+area.Height
		positions := make([]Point, 0, ((right-1-left)/size+1)*((bottom-1-top)/size+1))
		for y := top; y < bottom; y += size {
			for x := left; x < right; x += size {
				positions = append(positions, Point{x, y})
			}
		}
		return positions, nil
	}
	if len(stroke.Cells) == 0 || len(stroke.Cells) > scene.Width*scene.Height {
		return nil, artworkError("choose terrain cells to paint or erase")
	}
	if stroke.BrushSize != nil && *stroke.BrushSize > 1 {
		return brushPositions(scene, stroke.Cells, stroke.BrushSize, size)
	}
	positions := slices.Clone(stroke.Cells)
	slices.SortFunc(positions, pointOrder)
	return positions, nil
}

type TerrainPlacement struct {
	Point
	SetID string   `json:"setId,omitempty"`
	Cells []string `json:"cells"`
}

func (p TerrainPlacement) area() TileArea {
	size := 1
	if len(p.Cells) == 4 {
		size = 2
	}
	return TileArea{p.Point, size, size}
}

func (p TerrainPlacement) matches(cells []string, width int) bool {
	size := p.area().Width
	for i, tile := range p.Cells {
		if cells[(p.Y+i/size)*width+p.X+i%size] != tile {
			return false
		}
	}
	return true
}

func tileLayerCells(scene Scene, layer TileLayer) []string {
	cells := make([]string, scene.Width*scene.Height)
	for _, tile := range layer.Tiles {
		for y := tile.Y; y < tile.Y+tile.Height; y++ {
			start := y*scene.Width + tile.X
			for i := start; i < start+tile.Width; i++ {
				cells[i] = tile.Tile
			}
		}
	}
	return cells
}

func validateTerrainPlacements(scene Scene, layer TileLayer) error {
	if len(layer.TerrainPlacements) == 0 {
		return nil
	}
	cells := tileLayerCells(scene, layer)
	covered := make([]bool, len(cells))
	for _, p := range layer.TerrainPlacements {
		area := p.area()
		if (len(p.Cells) != 1 && len(p.Cells) != 4) || !area.inBounds(scene) ||
			(p.SetID != "" && !idPattern.MatchString(p.SetID)) || !p.matches(cells, scene.Width) {
			return artworkError("invalid terrain placement")
		}
		for i := range p.Cells {
			key := (p.Y+i/area.Width)*scene.Width + p.X + i%area.Width
			if covered[key] || !managedArtworkID("tile", p.Cells[i]) {
				return artworkError("invalid terrain placement cells")
			}
			covered[key] = true
		}
	}
	return nil
}

func pruneTerrainPlacements(scene Scene, layer *TileLayer) {
	if len(layer.TerrainPlacements) == 0 {
		return
	}
	cells := tileLayerCells(scene, *layer)
	layer.TerrainPlacements = slices.DeleteFunc(slices.Clone(layer.TerrainPlacements), func(p TerrainPlacement) bool {
		return !p.matches(cells, scene.Width)
	})
}

func moveTerrainPlacements(layer *TileLayer, source TileArea, destination Point) {
	if len(layer.TerrainPlacements) == 0 || source.Point == destination {
		return
	}
	placements := make([]TerrainPlacement, 0, len(layer.TerrainPlacements))
	for _, placement := range layer.TerrainPlacements {
		area := placement.area()
		switch area.overlapTiles(source) {
		case 0:
			placements = append(placements, placement)
		case len(placement.Cells):
			placement.X += destination.X - source.X
			placement.Y += destination.Y - source.Y
			if placement.X%area.Width == 0 && placement.Y%area.Height == 0 {
				placements = append(placements, placement)
			}
		}
	}
	layer.TerrainPlacements = placements
}

type TerrainPreview struct {
	Layer   TileLayer `json:"layer"`
	Changed bool      `json:"changed"`
}

func PreviewTerrain(saved Saved, sceneID, revision, layerID string, stroke TerrainStroke, draft *TileLayer) (TerrainPreview, error) {
	if revision == "" || revision != saved.Revision {
		return TerrainPreview{}, ErrStaleRevision
	}
	for _, scene := range saved.Project.Scenes {
		if scene.ID != sceneID {
			continue
		}
		if draft != nil {
			// Only the editor preview supplies its current working layer. The saved
			// revision still owns scene bounds and the imported terrain catalog.
			scene.TileLayers = []TileLayer{*draft}
			if err := validateTileLayers(scene); err != nil {
				return TerrainPreview{}, err
			}
		}
		for _, layer := range scene.TileLayers {
			if layer.ID == layerID {
				return paintTerrain(saved.Path, saved.Project, scene, layer, stroke)
			}
		}
		return TerrainPreview{}, artworkError("choose an artwork layer")
	}
	return TerrainPreview{}, ErrSceneNotFound
}

type terrainVariant struct {
	TiledTerrainVariant
	stamp TiledStamp
}

func (variant terrainVariant) weight(set TiledTerrainSet) float64 {
	if variant.Excluded || set.excludesWang(variant.Wang) {
		return 0
	}
	// Exact Wang matches share the same positive terrain factors, so only
	// the tile probabilities affect their relative weights.
	return tiledProbability(variant.stamp.Probability)
}

type weightedTerrainVariant struct {
	variant *terrainVariant
	upper   float64
}

func terrainChoices(set TiledTerrainSet, variants []terrainVariant) map[terrainWangID][]weightedTerrainVariant {
	choices := make(map[terrainWangID][]weightedTerrainVariant, len(variants))
	for i := range variants {
		variant := &variants[i]
		if weight := variant.weight(set); weight > 0 {
			choices[variant.Wang] = append(choices[variant.Wang], weightedTerrainVariant{variant, weight})
		}
	}
	for _, group := range choices {
		var largest, total float64
		for _, entry := range group {
			largest = max(largest, entry.upper)
		}
		for i := range group {
			// Scaling by the largest weight keeps the cumulative sum finite.
			total += group[i].upper / largest
			group[i].upper = total
		}
	}
	return choices
}

func chooseTerrainVariant(group []weightedTerrainVariant, p Point) *terrainVariant {
	if len(group) == 1 {
		return group[0].variant
	}
	bits := artworkPositionHash(p)
	total := group[len(group)-1].upper
	draw := float64(bits>>11) * (total / (1 << 53))
	i := sort.Search(len(group), func(i int) bool { return group[i].upper > draw })
	return group[i].variant
}

func artworkPositionHash(p Point) uint64 {
	// A SplitMix64 draw from the packed scene coordinates is independent of
	// stroke order, revision, and the generated IDs assigned on import.
	bits := uint64(p.X)<<32 | uint64(p.Y)
	bits += 0x9e3779b97f4a7c15
	bits = (bits ^ (bits >> 30)) * 0xbf58476d1ce4e5b9
	bits = (bits ^ (bits >> 27)) * 0x94d049bb133111eb
	bits ^= bits >> 31
	return bits
}

func terrainRules(project Project, setID string) (TiledTerrainSet, []terrainVariant, bool) {
	for _, pack := range project.ArtworkImports {
		for _, set := range pack.TerrainSets {
			if set.ID != setID {
				continue
			}
			stamps := make(map[string]TiledStamp, len(pack.Assets))
			for _, asset := range pack.Assets {
				if asset.Tiled != nil {
					stamps[asset.ID] = *asset.Tiled
				}
			}
			variants := make([]terrainVariant, 0, len(set.Variants))
			for _, variant := range set.Variants {
				variants = append(variants, terrainVariant{variant, stamps[variant.Tile]})
			}
			slices.SortFunc(variants, func(a, b terrainVariant) int { return a.stamp.ID - b.stamp.ID })
			return set, variants, true
		}
	}
	return TiledTerrainSet{}, nil, false
}

// The Wang order starts at the north edge and continues clockwise.
var wangNeighbors = [8]Point{{0, -1}, {1, -1}, {1, 0}, {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}}

func wangPeers(point Point, slot, size int) [3]Point {
	neighbor := func(index int) Point {
		delta := wangNeighbors[index%8]
		return Point{point.X + delta.X*size, point.Y + delta.Y*size}
	}
	if slot%2 == 0 {
		return [3]Point{neighbor(slot), neighbor(slot), neighbor(slot)}
	}
	return [3]Point{neighbor(slot - 1), neighbor(slot), neighbor(slot + 1)}
}

func pointOrder(a, b Point) int {
	if a.Y != b.Y {
		return a.Y - b.Y
	}
	return a.X - b.X
}

type terrainMatch struct {
	set       TiledTerrainSet
	positions []Point
	changes   map[Point]*terrainVariant
}

func paintTerrain(path string, project Project, scene Scene, layer TileLayer, stroke TerrainStroke) (TerrainPreview, error) {
	match, err := matchTerrain(context.Background(), path, project, scene, indexTerrainLayer(scene, layer), stroke)
	if err != nil {
		return TerrainPreview{}, err
	}
	if len(match.changes) == 0 {
		return TerrainPreview{Layer: layer}, nil
	}
	return TerrainPreview{Layer: replaceTerrainTiles(scene, layer, match), Changed: true}, nil
}

func matchTerrain(ctx context.Context, path string, project Project, scene Scene, index terrainLayerIndex, stroke TerrainStroke) (terrainMatch, error) {
	if err := ctx.Err(); err != nil {
		return terrainMatch{}, err
	}
	layer := index.layer
	if layer.Hidden || layer.Locked {
		return terrainMatch{}, artworkError("choose a visible, unlocked artwork layer")
	}
	set, variants, found := terrainRules(project, stroke.SetID)
	if !found || stroke.Color < 0 || stroke.Color > len(set.Colors) {
		return terrainMatch{}, artworkError("choose an imported terrain to paint or erase")
	}
	size := set.Size
	if err := stroke.validateTargets(); err != nil {
		return terrainMatch{}, err
	}
	byTile := make(map[string]*terrainVariant, len(variants))
	for i := range variants {
		byTile[variants[i].Tile] = &variants[i]
	}
	byWang := terrainChoices(set, variants)
	recognized := func(p Point) *terrainVariant {
		if !(TileArea{p, size, size}).inBounds(scene) {
			return nil
		}
		if placement, ok := index.placementAt(p, size); ok {
			if placement.SetID == "" || placement.SetID == set.ID {
				variant := byTile[placement.Cells[0]]
				if variant != nil && slices.Equal(placement.Cells, variant.stamp.Cells) {
					return variant
				}
			}
		} else if size == 1 {
			return byTile[index.tileAt(p)]
		}
		return nil
	}
	var positions []Point
	var err error
	if stroke.Fill != nil || stroke.Selection != nil {
		positions, err = stroke.fillPositions(ctx, scene, size, index, recognized)
	} else {
		positions, err = stroke.positions(scene, size)
	}
	if err != nil {
		return terrainMatch{}, err
	}
	targets := make(map[Point]bool, len(positions))
	affected := make(map[Point]bool)
	for i, p := range positions {
		if i%256 == 0 {
			if err := ctx.Err(); err != nil {
				return terrainMatch{}, err
			}
		}
		if !(TileArea{p, 1, 1}).inBounds(scene) {
			return terrainMatch{}, terrainAt(p, "Terrain is outside the scene")
		}
		p.X, p.Y = p.X/size*size, p.Y/size*size
		if targets[p] {
			continue
		}
		if !(TileArea{p, size, size}).inBounds(scene) {
			return terrainMatch{}, terrainAt(p, "The full terrain tile needs room inside the scene")
		}
		if recognized(p) == nil {
			if !index.emptyStamp(p, size) {
				return terrainMatch{}, terrainAt(p, "Other artwork occupies this terrain tile")
			}
			if stroke.Color == 0 {
				continue
			}
		}
		targets[p] = true
		affected[p] = true
		for slot := range wangNeighbors {
			if !tiledTerrainSlot(set.Type, slot) {
				continue
			}
			for _, peer := range wangPeers(p, slot, size) {
				if recognized(peer) != nil {
					affected[peer] = true
				}
			}
		}
	}
	positions = positions[:0]
	for p := range affected {
		positions = append(positions, p)
	}
	slices.SortFunc(positions, pointOrder)
	changes := make(map[Point]*terrainVariant, len(positions))
	for i, p := range positions {
		if i%256 == 0 {
			if err := ctx.Err(); err != nil {
				return terrainMatch{}, err
			}
		}
		if targets[p] && stroke.Color == 0 {
			changes[p] = nil
			continue
		}
		previous := recognized(p)
		var wang terrainWangID
		if previous != nil {
			wang = previous.Wang
		}
		for slot := range wang {
			if !tiledTerrainSlot(set.Type, slot) {
				continue
			}
			touched, connected := targets[p], true
			for _, peer := range wangPeers(p, slot, size) {
				touched = touched || targets[peer]
				connected = connected && (targets[peer] || recognized(peer) != nil)
			}
			if !touched {
				continue
			}
			if connected || set.Type == "corner" {
				wang[slot] = stroke.Color
			} else {
				wang[slot] = 0
			}
		}
		variant := previous
		if previous != nil && previous.Wang == wang && !targets[p] {
			continue // Unchanged neighbors retain even manually placed variants.
		}
		if previous == nil || previous.Wang != wang || previous.weight(set) == 0 {
			group := byWang[wang]
			if len(group) == 0 {
				return terrainMatch{}, terrainAt(p, "No matching tile in "+set.Name)
			}
			variant = chooseTerrainVariant(group, p)
		}
		placement, _ := index.placementAt(p, size)
		if previous != variant || (targets[p] && placement.SetID != set.ID) {
			changes[p] = variant
		}
	}
	if len(changes) == 0 {
		return terrainMatch{}, nil
	}
	resolved := make(map[string]bool)
	for i, p := range positions {
		if i%256 == 0 {
			if err := ctx.Err(); err != nil {
				return terrainMatch{}, err
			}
		}
		variant := changes[p]
		if variant == nil {
			continue
		}
		for _, tile := range variant.stamp.Cells {
			if !resolved[tile] {
				if _, err := resolveArtworkAsset(path, project, "tile", tile); err != nil {
					return terrainMatch{}, err
				}
				resolved[tile] = true
			}
		}
	}
	return terrainMatch{set: set, positions: positions, changes: changes}, nil
}

func terrainAt(p Point, message string) error {
	return artworkError(fmt.Sprintf("%s at (%d, %d).", message, p.X, p.Y))
}

func (match terrainMatch) cuts(x, y int) bool {
	size := match.set.Size
	_, changed := match.changes[Point{x / size * size, y / size * size}]
	return changed
}

func (match terrainMatch) appendTiles(layer *TileLayer) {
	size := match.set.Size
	for _, p := range match.positions {
		variant := match.changes[p]
		if variant == nil {
			continue
		}
		for i, tile := range variant.stamp.Cells {
			layer.Tiles = append(layer.Tiles, PaintedTile{tile, TileArea{Point{p.X + i%size, p.Y + i/size}, 1, 1}})
		}
		layer.TerrainPlacements = append(layer.TerrainPlacements, TerrainPlacement{p, match.set.ID, variant.stamp.Cells})
	}
}

func replaceTerrainTiles(scene Scene, layer TileLayer, match terrainMatch) TileLayer {
	layer.Tiles = withoutArtworkCells(layer.Tiles, match.cuts)
	pruneTerrainPlacements(scene, &layer)
	match.appendTiles(&layer)
	return layer
}

func withoutArtworkCells(regions []PaintedTile, cut func(x, y int) bool) []PaintedTile {
	tiles := make([]PaintedTile, 0, len(regions))
	for _, tile := range regions {
		// Keep untouched regions as they were, including their ordering.
		firstChangedRow := tile.Y
		for ; firstChangedRow < tile.Y+tile.Height; firstChangedRow++ {
			x := tile.X
			for ; x < tile.X+tile.Width && !cut(x, firstChangedRow); x++ {
			}
			if x < tile.X+tile.Width {
				break
			}
		}
		if firstChangedRow == tile.Y+tile.Height {
			tiles = append(tiles, tile)
			continue
		}
		if firstChangedRow > tile.Y {
			tiles = append(tiles, PaintedTile{tile.Tile, TileArea{tile.Point, tile.Width, firstChangedRow - tile.Y}})
		}
		for y := firstChangedRow; y < tile.Y+tile.Height; y++ {
			end := tile.X + tile.Width
			start := tile.X
			for x := start; x < end; x++ {
				if cut(x, y) {
					if x > start {
						tiles = append(tiles, PaintedTile{tile.Tile, TileArea{Point{start, y}, x - start, 1}})
					}
					start = x + 1
				}
			}
			if start < end {
				tiles = append(tiles, PaintedTile{tile.Tile, TileArea{Point{start, y}, end - start, 1}})
			}
		}
	}
	return tiles
}
