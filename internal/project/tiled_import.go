package project

import (
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"image"
	"image/color"
	"path"
	"path/filepath"
	"strings"
)

type tiledSheet struct {
	Name    string `json:"name" xml:"name,attr"`
	Width   int    `json:"tilewidth" xml:"tilewidth,attr"`
	Height  int    `json:"tileheight" xml:"tileheight,attr"`
	Count   int    `json:"tilecount" xml:"tilecount,attr"`
	Columns int    `json:"columns" xml:"columns,attr"`
	Margin  int    `json:"margin" xml:"margin,attr"`
	Spacing int    `json:"spacing" xml:"spacing,attr"`
}

type tiledArtwork struct {
	name        string
	cuts        []artworkCut
	stamps      []TiledStamp
	transparent *color.NRGBA
	sets        []tiledWangSet
	layout      *ArtworkSheet
}

func readTiledSheet(img image.Image, input ImportArtworkInput, checkPNGName bool) (tiledArtwork, error) {
	var sheet tiledSheet
	var source, transparent string
	var err error
	var sets []tiledWangSet
	var probabilities []tiledTileProbability
	switch strings.ToLower(filepath.Ext(input.ManifestName)) {
	case ".tsj":
		var data struct {
			tiledSheet
			Type        string                 `json:"type"`
			Image       string                 `json:"image"`
			Transparent string                 `json:"transparentcolor"`
			Sets        []tiledWangSet         `json:"wangsets"`
			Tiles       []tiledTileProbability `json:"tiles"`
		}
		err = json.Unmarshal(input.Manifest, &data)
		if err == nil && data.Type != "tileset" {
			err = fmt.Errorf("expected a tileset")
		}
		sheet, source, transparent = data.tiledSheet, data.Image, data.Transparent
		sets, probabilities = data.Sets, data.Tiles
	case ".tsx":
		var data struct {
			XMLName xml.Name `xml:"tileset"`
			tiledSheet
			Sets   []tiledWangSet         `xml:"wangsets>wangset"`
			Tiles  []tiledTileProbability `xml:"tile"`
			Images []struct {
				Source      string `xml:"source,attr"`
				Transparent string `xml:"trans,attr"`
			} `xml:"image"`
		}
		err = xml.Unmarshal(input.Manifest, &data)
		sheet = data.tiledSheet
		sets, probabilities = data.Sets, data.Tiles
		if len(data.Images) == 1 {
			source, transparent = data.Images[0].Source, data.Images[0].Transparent
		}
	default:
		return tiledArtwork{}, artworkError("choose a Tiled .tsj or .tsx tileset")
	}
	if err != nil {
		return tiledArtwork{}, artworkError("could not read the Tiled tileset")
	}
	if source == "" || strings.ContainsAny(source, ":\\") || path.IsAbs(source) || !strings.EqualFold(path.Ext(source), ".png") {
		return tiledArtwork{}, artworkError("the Tiled tileset must reference one relative PNG sheet")
	}
	if checkPNGName && path.Base(source) != filepath.Base(input.PNGName) {
		return tiledArtwork{}, artworkError("choose the referenced PNG: " + path.Base(source))
	}
	if sheet.Width != sheet.Height || (sheet.Width != pixelsPerTile && sheet.Width != 2*pixelsPerTile) {
		return tiledArtwork{}, artworkError("Tiled import supports 8×8 and 16×16 source tiles")
	}
	columns, rows := sheet.Width/pixelsPerTile, sheet.Height/pixelsPerTile
	bounds := img.Bounds()
	if sheet.Count < 1 || sheet.Count > maxImportedTiles/(columns*rows) ||
		sheet.Columns < 1 || sheet.Columns > sheet.Count ||
		sheet.Margin < 0 || sheet.Margin > min(bounds.Dx(), bounds.Dy())/2 ||
		sheet.Spacing < 0 || sheet.Spacing > max(bounds.Dx(), bounds.Dy()) {
		return tiledArtwork{}, artworkError("invalid Tiled sheet layout")
	}
	tileProbabilities := make(map[int]*float64, len(probabilities))
	for _, tile := range probabilities {
		if !validTiledProbability(tile.Probability) {
			return tiledArtwork{}, artworkError(fmt.Sprintf("invalid Tiled probability for tile %d", tile.ID))
		}
		tileProbabilities[tile.ID] = tile.Probability
	}
	stepX, stepY := sheet.Width+sheet.Spacing, sheet.Height+sheet.Spacing
	right := 2*sheet.Margin + (sheet.Columns-1)*stepX + sheet.Width
	bottom := 2*sheet.Margin + ((sheet.Count-1)/sheet.Columns)*stepY + sheet.Height
	if right > bounds.Dx() || bottom > bounds.Dy() {
		return tiledArtwork{}, artworkError("the Tiled sheet layout exceeds the PNG dimensions")
	}
	var colorKey *color.NRGBA
	if transparent != "" {
		colorKey, err = parseTiledTransparency(transparent)
		if err != nil {
			return tiledArtwork{}, err
		}
	}
	name := strings.TrimSpace(sheet.Name)
	if name == "" {
		name = strings.TrimSuffix(path.Base(source), path.Ext(source))
	}
	cuts := make([]artworkCut, 0, sheet.Count*columns*rows)
	stamps := make([]TiledStamp, 0, sheet.Count)
	for id := range sheet.Count {
		origin := bounds.Min.Add(image.Pt(sheet.Margin+(id%sheet.Columns)*stepX, sheet.Margin+(id/sheet.Columns)*stepY))
		stamps = append(stamps, TiledStamp{
			ID: id, Width: columns, Height: rows, Cells: make([]string, columns*rows),
			Probability: tileProbabilities[id],
		})
		for y := range rows {
			for x := range columns {
				start := origin.Add(image.Pt(x*pixelsPerTile, y*pixelsPerTile))
				cuts = append(cuts, artworkCut{
					name:   fmt.Sprintf("%s · Tile %d", name, id),
					kind:   "tile",
					bounds: image.Rectangle{Min: start, Max: start.Add(image.Pt(pixelsPerTile, pixelsPerTile))},
				})
			}
		}
	}
	layout := &ArtworkSheet{
		Width: bounds.Dx(), Height: bounds.Dy(), TileSize: sheet.Width,
		Columns: sheet.Columns, Margin: sheet.Margin, Spacing: sheet.Spacing,
	}
	return tiledArtwork{name: name, cuts: cuts, stamps: stamps, transparent: colorKey, sets: sets, layout: layout}, nil
}

func parseTiledTransparency(value string) (*color.NRGBA, error) {
	rgb, err := hex.DecodeString(strings.TrimPrefix(value, "#"))
	if err != nil || len(rgb) != 3 {
		return nil, artworkError("invalid Tiled transparent color")
	}
	return &color.NRGBA{R: rgb[0], G: rgb[1], B: rgb[2]}, nil
}

// Imported cells are tightly packed NRGBA images.
func applyTiledTransparency(cell *image.NRGBA, key color.NRGBA) {
	for offset := 0; offset < len(cell.Pix); offset += 4 {
		if cell.Pix[offset] == key.R && cell.Pix[offset+1] == key.G && cell.Pix[offset+2] == key.B {
			clear(cell.Pix[offset : offset+4])
		}
	}
}

func validateTiledStamps(assets []ImportedArtwork) error {
	byID := make(map[string]ImportedArtwork, len(assets))
	for _, asset := range assets {
		byID[asset.ID] = asset
	}
	sourceIDs := map[int]bool{}
	usedCells := map[string]bool{}
	for _, asset := range assets {
		stamp := asset.Tiled
		if stamp == nil {
			continue
		}
		if stamp.ID < 0 || sourceIDs[stamp.ID] || stamp.Width < 1 || stamp.Width > maxSceneTiles ||
			stamp.Height < 1 || stamp.Height > maxSceneTiles || len(stamp.Cells) != stamp.Width*stamp.Height ||
			stamp.Cells[0] != asset.ID {
			return artworkError("invalid Tiled stamp")
		}
		if !validTiledProbability(stamp.Probability) {
			return artworkError("invalid Tiled tile probability")
		}
		sourceIDs[stamp.ID] = true
		for _, cell := range stamp.Cells {
			if byID[cell].Kind != "tile" || usedCells[cell] {
				return artworkError("invalid Tiled stamp cell")
			}
			usedCells[cell] = true
		}
	}
	return nil
}
