package project

func validBrushSize(size *int) bool {
	return size == nil || *size == 1 || *size == 3 || *size == 5
}

// brushPositions forms the union of centered footprints on a scene-aligned
// grid. When stampSize is 2, only complete 16×16 stamps can be targeted.
func brushPositions(scene Scene, centers []Point, brushSize *int, stampSize int) ([]Point, error) {
	if len(centers) == 0 || len(centers) > scene.Width*scene.Height {
		return nil, artworkError("provide stroke centers inside the scene")
	}
	columns, rows := scene.Width/stampSize, scene.Height/stampSize
	covered := make([]bool, columns*rows)
	radius := 0
	if brushSize != nil {
		radius = *brushSize / 2
	}
	for _, p := range centers {
		if !(TileArea{p, 1, 1}).inBounds(scene) {
			return nil, terrainAt(p, "The brush center is outside the scene")
		}
		x, y := p.X/stampSize, p.Y/stampSize
		if x >= columns || y >= rows {
			return nil, terrainAt(Point{x * stampSize, y * stampSize}, "The full terrain tile needs room inside the scene")
		}
		for row := max(0, y-radius); row < min(rows, y+radius+1); row++ {
			for col := max(0, x-radius); col < min(columns, x+radius+1); col++ {
				covered[row*columns+col] = true
			}
		}
	}
	var positions []Point
	for i, touched := range covered {
		if touched {
			positions = append(positions, Point{i % columns * stampSize, i / columns * stampSize})
		}
	}
	return positions, nil
}

func paintArtworkStroke(scene Scene, layer *TileLayer, edit ArtworkEdit) error {
	positions, err := brushPositions(scene, edit.Positions, edit.BrushSize, 1)
	if err != nil {
		return err
	}
	touched := make([]bool, scene.Width*scene.Height)
	for _, p := range positions {
		touched[p.Y*scene.Width+p.X] = true
	}
	if edit.Op == "paint" {
		for _, tile := range layer.Tiles {
			if tile.Tile != edit.Tile {
				continue
			}
			for y := tile.Y; y < tile.Y+tile.Height; y++ {
				start := y*scene.Width + tile.X
				clear(touched[start : start+tile.Width])
			}
		}
	}
	tiles := withoutArtworkCells(layer.Tiles, func(x, y int) bool {
		return touched[y*scene.Width+x]
	})
	if edit.Op == "paint" {
		// Store each horizontal run as one region, even when several
		// overlapping footprints contributed to it.
		for i := 0; i < len(positions); {
			p := positions[i]
			i++
			if !touched[p.Y*scene.Width+p.X] {
				continue
			}
			end := p.X + 1
			for i < len(positions) && positions[i] == (Point{end, p.Y}) && touched[p.Y*scene.Width+end] {
				end++
				i++
			}
			tiles = append(tiles, PaintedTile{edit.Tile, TileArea{p, end - p.X, 1}})
		}
	}
	layer.Tiles = tiles
	return nil
}
