package project

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"image"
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

func readTiledSheet(img image.Image, input ImportArtworkInput) ([]artworkCut, []TiledStamp, string, error) {
	var sheet tiledSheet
	var source string
	var err error
	switch strings.ToLower(filepath.Ext(input.ManifestName)) {
	case ".tsj":
		var data struct {
			tiledSheet
			Type  string `json:"type"`
			Image string `json:"image"`
		}
		err = json.Unmarshal(input.Manifest, &data)
		if err == nil && data.Type != "tileset" {
			err = fmt.Errorf("expected a tileset")
		}
		sheet, source = data.tiledSheet, data.Image
	case ".tsx":
		var data struct {
			XMLName xml.Name `xml:"tileset"`
			tiledSheet
			Images []struct {
				Source string `xml:"source,attr"`
			} `xml:"image"`
		}
		err = xml.Unmarshal(input.Manifest, &data)
		sheet = data.tiledSheet
		if len(data.Images) == 1 {
			source = data.Images[0].Source
		}
	default:
		return nil, nil, "", artworkError("choose a Tiled .tsj or .tsx tileset")
	}
	if err != nil {
		return nil, nil, "", artworkError("could not read the Tiled tileset")
	}
	if source == "" || strings.ContainsAny(source, ":\\") || path.IsAbs(source) || !strings.EqualFold(path.Ext(source), ".png") {
		return nil, nil, "", artworkError("the Tiled tileset must reference one relative PNG sheet")
	}
	if path.Base(source) != filepath.Base(input.PNGName) {
		return nil, nil, "", artworkError("choose the referenced PNG: " + path.Base(source))
	}
	if sheet.Width != sheet.Height || (sheet.Width != pixelsPerTile && sheet.Width != 2*pixelsPerTile) {
		return nil, nil, "", artworkError("Tiled import supports 8×8 and 16×16 source tiles")
	}
	columns, rows := sheet.Width/pixelsPerTile, sheet.Height/pixelsPerTile
	bounds := img.Bounds()
	if sheet.Count < 1 || sheet.Count > maxImportedTiles/(columns*rows) ||
		sheet.Columns < 1 || sheet.Columns > sheet.Count ||
		sheet.Margin < 0 || sheet.Margin > min(bounds.Dx(), bounds.Dy())/2 ||
		sheet.Spacing < 0 || sheet.Spacing > max(bounds.Dx(), bounds.Dy()) {
		return nil, nil, "", artworkError("invalid Tiled sheet layout")
	}
	stepX, stepY := sheet.Width+sheet.Spacing, sheet.Height+sheet.Spacing
	right := 2*sheet.Margin + (sheet.Columns-1)*stepX + sheet.Width
	bottom := 2*sheet.Margin + ((sheet.Count-1)/sheet.Columns)*stepY + sheet.Height
	if right > bounds.Dx() || bottom > bounds.Dy() {
		return nil, nil, "", artworkError("the Tiled sheet layout exceeds the PNG dimensions")
	}
	name := strings.TrimSpace(sheet.Name)
	if name == "" {
		name = strings.TrimSuffix(path.Base(source), path.Ext(source))
	}
	cuts := make([]artworkCut, 0, sheet.Count*columns*rows)
	stamps := make([]TiledStamp, 0, sheet.Count)
	for id := range sheet.Count {
		origin := bounds.Min.Add(image.Pt(sheet.Margin+(id%sheet.Columns)*stepX, sheet.Margin+(id/sheet.Columns)*stepY))
		stamps = append(stamps, TiledStamp{ID: id, Width: columns, Height: rows, Cells: make([]string, columns*rows)})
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
	return cuts, stamps, name, nil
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
