package project

import "io/fs"

// ArtworkSheet describes the original PNG in pixels. Columns is the source
// grid stride, which may differ from the image width when a Tiled sheet has
// margins, spacing, or unused space.
type ArtworkSheet struct {
	Width    int `json:"width"`
	Height   int `json:"height"`
	TileSize int `json:"tileSize"`
	Columns  int `json:"columns"`
	Margin   int `json:"margin"`
	Spacing  int `json:"spacing"`
}

func gridArtworkSheet(width, height int) *ArtworkSheet {
	return &ArtworkSheet{Width: width, Height: height, TileSize: pixelsPerTile, Columns: width / pixelsPerTile}
}

func (sheet ArtworkSheet) fits(column, row int) bool {
	step := sheet.TileSize + sheet.Spacing
	return column >= 0 && column < sheet.Columns && row >= 0 &&
		column <= (sheet.Width-2*sheet.Margin-sheet.TileSize)/step &&
		row <= (sheet.Height-2*sheet.Margin-sheet.TileSize)/step
}

func validateArtworkSheet(pack ArtworkImport) error {
	sheet := pack.TileSheet
	if sheet == nil {
		return nil
	}
	const maxSize = maxSceneTiles * pixelsPerTile
	if sheet.Width < 1 || sheet.Height < 1 || sheet.Width > maxSize || sheet.Height > maxSize ||
		sheet.Width > maxImportedPixels/sheet.Height ||
		(sheet.TileSize != pixelsPerTile && sheet.TileSize != 2*pixelsPerTile) ||
		sheet.Columns < 1 || sheet.Columns > maxSceneTiles ||
		sheet.Margin < 0 || sheet.Margin > (min(sheet.Width, sheet.Height)-sheet.TileSize)/2 ||
		sheet.Spacing < 0 || sheet.Spacing > max(sheet.Width, sheet.Height) ||
		min(sheet.Width, sheet.Height) < sheet.TileSize || !sheet.fits(sheet.Columns-1, 0) {
		return artworkError("invalid artwork sheet layout")
	}
	positions := make(map[Point]bool)
	for _, asset := range pack.Assets {
		var cell Point
		switch {
		case asset.Tiled != nil:
			tile := asset.Tiled
			cell = Point{X: tile.ID % sheet.Columns, Y: tile.ID / sheet.Columns}
			if asset.Kind != "tile" || tile.Width*pixelsPerTile != sheet.TileSize ||
				tile.Height*pixelsPerTile != sheet.TileSize {
				return artworkError("invalid Tiled source tile position")
			}
		case asset.SourceCell != nil:
			cell = *asset.SourceCell
			if sheet.TileSize != pixelsPerTile || sheet.Margin != 0 || sheet.Spacing != 0 {
				return artworkError("invalid tile source sheet position")
			}
		default:
			continue
		}
		if positions[cell] || !sheet.fits(cell.X, cell.Y) {
			return artworkError("invalid tile source sheet position")
		}
		positions[cell] = true
	}
	if len(positions) == 0 {
		return artworkError("an artwork sheet must contain a tile")
	}
	return nil
}

// ReadArtworkSheet returns the project-scoped sheet preview. Tiled previews
// have the same color key applied as their brush tiles.
func ReadArtworkSheet(path string, p Project, id string) ([]byte, error) {
	for _, pack := range p.ArtworkImports {
		if pack.ID != id || pack.TileSheet == nil {
			continue
		}
		if pack.SheetPreview != "" {
			return readArtworkBlob(path, pack.SheetPreview)
		}
		return readArtworkBlob(path, pack.Source)
	}
	return nil, fs.ErrNotExist
}
