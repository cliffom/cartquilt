package project

import "context"

func (stroke TerrainStroke) validateTargets() error {
	if !validBrushSize(stroke.BrushSize) || (stroke.BrushSize != nil && stroke.Cells == nil) {
		return artworkError("choose a freehand brush size of 1, 3, or 5 terrain stamps")
	}
	count := 0
	for _, supplied := range []bool{stroke.Cells != nil, stroke.Area != nil, stroke.Fill != nil, stroke.Selection != nil} {
		if supplied {
			count++
		}
	}
	if count > 1 {
		return artworkError("supply exactly one terrain target (cells, rectangle, contiguous fill, or selection)")
	}
	return nil
}

func (index terrainLayerIndex) emptyStamp(origin Point, size int) bool {
	for y := origin.Y; y < origin.Y+size; y++ {
		for x := origin.X; x < origin.X+size; x++ {
			if index.tileAt(Point{x, y}) != "" {
				return false
			}
		}
	}
	return true
}

type terrainFillCell uint8

const (
	terrainFillBlocked terrainFillCell = iota
	terrainFillEmpty
	terrainFillRecognized
)

func (stroke TerrainStroke) fillPositions(ctx context.Context, scene Scene, size int, index terrainLayerIndex, recognized func(Point) *terrainVariant) ([]Point, error) {
	bounds := TileArea{Point{}, scene.Width, scene.Height}
	switch {
	case stroke.Selection != nil:
		bounds = *stroke.Selection
	case stroke.Fill.Bounds != nil:
		bounds = *stroke.Fill.Bounds
	}
	if !bounds.inBounds(scene) {
		return nil, terrainAt(bounds.Point, "Terrain fill bounds are outside the scene")
	}

	// The fill is bounded by complete, aligned terrain tiles. Partial stamps
	// at the selection or scene edge are boundaries.
	left, top := (bounds.X+size-1)/size*size, (bounds.Y+size-1)/size*size
	right, bottom := (bounds.X+bounds.Width)/size*size, (bounds.Y+bounds.Height)/size*size
	at := func(p Point) terrainFillCell {
		if recognized(p) != nil {
			return terrainFillRecognized
		}
		if stroke.Color != 0 && index.emptyStamp(p, size) {
			return terrainFillEmpty
		}
		return terrainFillBlocked
	}

	var positions []Point
	if stroke.Selection != nil {
		for y := top; y < bottom; y += size {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			for x := left; x < right; x += size {
				p := Point{x, y}
				if at(p) != terrainFillBlocked {
					positions = append(positions, p)
				}
			}
		}
		return positions, nil
	}

	if stroke.Fill.Seed == nil {
		return nil, artworkError("choose a terrain fill seed")
	}
	seed := *stroke.Fill.Seed
	if !(TileArea{seed, 1, 1}).inBounds(scene) {
		return nil, terrainAt(seed, "Terrain fill seed is outside the scene")
	}
	origin := Point{seed.X / size * size, seed.Y / size * size}
	contains := func(p Point) bool {
		return p.X >= left && p.X < right && p.Y >= top && p.Y < bottom
	}
	if !contains(origin) {
		return nil, nil
	}
	source := at(origin)
	if source == terrainFillBlocked {
		return nil, nil
	}

	width := (right - left) / size
	visited := make([]bool, width*((bottom-top)/size))
	visit := func(p Point) {
		key := (p.Y-top)/size*width + (p.X-left)/size
		if !visited[key] {
			visited[key] = true
			if at(p) == source {
				positions = append(positions, p)
			}
		}
	}
	visit(origin)
	for i := 0; i < len(positions); i++ {
		if i%256 == 0 {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
		}
		p := positions[i]
		for slot := 0; slot < len(wangNeighbors); slot += 2 {
			delta := wangNeighbors[slot]
			neighbor := Point{p.X + delta.X*size, p.Y + delta.Y*size}
			if contains(neighbor) {
				visit(neighbor)
			}
		}
	}
	return positions, nil
}
