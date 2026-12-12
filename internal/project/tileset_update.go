package project

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"slices"
)

type TilesetChange struct {
	TileID string         `json:"tileId"`
	Cell   Point          `json:"cell"`
	Scenes []TilesetScene `json:"scenes"`
}

type TilesetScene struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type TilesetUpdate struct {
	Revision         string          `json:"revision"`
	PackID           string          `json:"packId"`
	PackName         string          `json:"packName"`
	Source           string          `json:"source"`
	Changes          []TilesetChange `json:"changes"`
	SourceOnly       bool            `json:"sourceOnly,omitempty"`
	TileSheet        *ArtworkSheet   `json:"tileSheet,omitempty"`
	SheetPreview     string          `json:"tileSheetPreview,omitempty"`
	TransparentColor string          `json:"tiledTransparentColor,omitempty"`
}

func (pack ArtworkImport) isTiledSheet() bool {
	return len(pack.Assets) > 0 && pack.Assets[0].Tiled != nil
}

func (pack ArtworkImport) isTilesheet() bool {
	if pack.isTiledSheet() {
		return true
	}
	return len(pack.Atlas) == 0 && len(pack.Assets) > 0 && !slices.ContainsFunc(pack.Assets, func(asset ImportedArtwork) bool {
		return asset.Kind != "tile" || asset.SourceCell == nil || asset.Region != ""
	})
}

type TilesetDefinition struct {
	Name string
	Data []byte
}

// PrepareTilesetUpdate compares pixels at sheet coordinates and binds the review to
// the exact saved revision and replacement bytes. No files are written before apply.
func PrepareTilesetUpdate(path, baseRevision, packID string, data []byte, definition *TilesetDefinition) (TilesetUpdate, func() (Snapshot, error), error) {
	saved, err := loadManifest(path)
	if err != nil {
		return TilesetUpdate{}, nil, err
	}
	if saved.Revision != baseRevision {
		return TilesetUpdate{}, nil, ErrStaleRevision
	}
	index := slices.IndexFunc(saved.Project.ArtworkImports, func(pack ArtworkImport) bool { return pack.ID == packID })
	if index < 0 || !saved.Project.ArtworkImports[index].isTilesheet() {
		return TilesetUpdate{}, nil, artworkError("choose an imported PNG tilesheet")
	}
	pack := saved.Project.ArtworkImports[index]
	source, err := readArtworkBlob(saved.Path, pack.Source)
	if err != nil {
		return TilesetUpdate{}, nil, err
	}
	original, err := decodeArtworkPNG(source)
	if err != nil {
		return TilesetUpdate{}, nil, err
	}
	replacement, err := decodeArtworkPNG(data)
	if err != nil {
		return TilesetUpdate{}, nil, err
	}
	grid := original.Bounds().Size()
	if replacement.Bounds().Size() != grid {
		actual := replacement.Bounds().Size()
		return TilesetUpdate{}, nil, artworkError(fmt.Sprintf("replacement is %d×%d pixels. Choose a %d×%d PNG to match the existing source sheet", actual.X, actual.Y, grid.X, grid.Y))
	}
	recoveredLayout := pack.TileSheet == nil && pack.isTiledSheet()
	var key *color.NRGBA
	if definition != nil {
		pack, key, err = recoverTiledDefinition(saved.Path, pack, original, definition)
	} else if recoveredLayout {
		err = artworkError("Choose the original Tiled definition to recover this import's source layout.")
	} else {
		key, err = pack.updateTransparency(saved.Path, original)
	}
	if err != nil {
		return TilesetUpdate{}, nil, err
	}
	cells, err := pack.updateCells(grid)
	if err != nil {
		return TilesetUpdate{}, nil, err
	}

	pack.Assets = slices.Clone(pack.Assets)
	data = bytes.Clone(data)
	pack.Source = artworkDigest(data)
	blobs := map[string][]byte{pack.Source: data}
	review := TilesetUpdate{Revision: saved.Revision, PackID: pack.ID, PackName: pack.Name, Source: pack.Source, Changes: []TilesetChange{}}
	changes := make(map[string]int)
	reports := make(map[string]int)
	for i, asset := range pack.Assets {
		cell := cells[asset.ID]
		next := artworkCell(replacement, cell.bounds)
		previous := artworkCell(original, cell.bounds)
		if key != nil {
			applyTiledTransparency(next, *key)
			applyTiledTransparency(previous, *key)
		}
		if bytes.Equal(previous.Pix, next.Pix) {
			continue
		}
		encoded, err := encodeArtworkCell(next)
		if err != nil {
			return TilesetUpdate{}, nil, err
		}
		digest := artworkDigest(encoded)
		pack.Assets[i].Image = digest
		blobs[digest] = encoded
		report, exists := reports[cell.sourceID]
		if !exists {
			report = len(review.Changes)
			reports[cell.sourceID] = report
			review.Changes = append(review.Changes, TilesetChange{cell.sourceID, cell.position, []TilesetScene{}})
		}
		changes[asset.ID] = report
	}
	var nextSheet *image.NRGBA
	if len(changes) == 0 && pack.isTiledSheet() {
		before := normalizedTilesetCell(original, original.Bounds(), key)
		nextSheet = normalizedTilesetCell(replacement, replacement.Bounds(), key)
		review.SourceOnly = !bytes.Equal(before.Pix, nextSheet.Pix)
	}
	changed := len(changes) != 0 || review.SourceOnly
	if changed && key != nil {
		pack.TransparentColor = hex.EncodeToString([]byte{key.R, key.G, key.B})
		if nextSheet == nil {
			nextSheet = normalizedTilesetCell(replacement, replacement.Bounds(), key)
		}
		encoded, err := encodeArtworkCell(nextSheet)
		if err != nil {
			return TilesetUpdate{}, nil, err
		}
		pack.SheetPreview = artworkDigest(encoded)
		blobs[pack.SheetPreview] = encoded
	}
	review.TileSheet, review.SheetPreview, review.TransparentColor = pack.TileSheet, pack.SheetPreview, pack.TransparentColor
	if len(changes) != 0 {
		for _, scene := range saved.Project.Scenes {
			used := make(map[int]bool)
			for _, layer := range scene.TileLayers {
				for _, tile := range layer.Tiles {
					if i, ok := changes[tile.Tile]; ok && !used[i] {
						review.Changes[i].Scenes = append(review.Changes[i].Scenes, TilesetScene{scene.ID, scene.Name})
						used[i] = true
					}
				}
			}
		}
	}
	return review, func() (Snapshot, error) {
		if !changed {
			latest, err := Load(saved.Path)
			if err == nil && latest.Revision != baseRevision {
				err = ErrStaleRevision
			}
			if err == nil {
				latest = WithActorReceipts(saved.Path, latest)
			}
			return latest, err
		}
		result, err := writeManifestArray(saved.Path, baseRevision, "artworkImports", func(path string, _ Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
			entry, err := updateTilesetRecord(entries[index], pack, changes, recoveredLayout)
			if err != nil {
				return nil, "", err
			}
			if err := writeArtworkBlobs(path, blobs); err != nil {
				return nil, "", err
			}
			entries[index] = entry
			return entries, "", nil
		})
		return result.Snapshot, err
	}, nil
}

type tilesetUpdateCell struct {
	sourceID string
	position Point
	bounds   image.Rectangle
}

func (pack ArtworkImport) updateCells(size image.Point) (map[string]tilesetUpdateCell, error) {
	cells := make(map[string]tilesetUpdateCell, len(pack.Assets))
	bounds := image.Rectangle{Max: size}
	cellBounds := func(origin image.Point) image.Rectangle {
		return image.Rectangle{Min: origin, Max: origin.Add(image.Pt(pixelsPerTile, pixelsPerTile))}
	}
	invalid := artworkError("the imported pack does not match its source grid")
	if pack.isTiledSheet() {
		sheet := pack.TileSheet
		if size != image.Pt(sheet.Width, sheet.Height) {
			return nil, invalid
		}
		step := sheet.TileSize + sheet.Spacing
		for _, asset := range pack.Assets {
			stamp := asset.Tiled
			if stamp == nil {
				continue
			}
			position := Point{X: stamp.ID % sheet.Columns, Y: stamp.ID / sheet.Columns}
			origin := image.Pt(sheet.Margin+position.X*step, sheet.Margin+position.Y*step)
			for i, id := range stamp.Cells {
				rect := cellBounds(origin.Add(image.Pt(i%stamp.Width*pixelsPerTile, i/stamp.Width*pixelsPerTile)))
				if !rect.In(bounds) {
					return nil, invalid
				}
				cells[id] = tilesetUpdateCell{asset.ID, position, rect}
			}
		}
		if len(cells) != len(pack.Assets) {
			return nil, invalid
		}
		return cells, nil
	}
	if size.X%pixelsPerTile != 0 || size.Y%pixelsPerTile != 0 ||
		len(pack.Assets) != (size.X/pixelsPerTile)*(size.Y/pixelsPerTile) {
		return nil, invalid
	}
	seen := make(map[Point]bool, len(pack.Assets))
	for _, asset := range pack.Assets {
		position := *asset.SourceCell
		rect := cellBounds(image.Pt(position.X*pixelsPerTile, position.Y*pixelsPerTile))
		if seen[position] || !rect.In(bounds) {
			return nil, invalid
		}
		seen[position] = true
		cells[asset.ID] = tilesetUpdateCell{asset.ID, position, rect}
	}
	return cells, nil
}

func (pack ArtworkImport) updateTransparency(path string, original image.Image) (*color.NRGBA, error) {
	if pack.TransparentColor != "" {
		return parseTiledTransparency(pack.TransparentColor)
	}
	if pack.SheetPreview == "" {
		return nil, nil
	}
	// Older imports stored the keyed preview but did not store the key.
	data, err := readArtworkBlob(path, pack.SheetPreview)
	if err != nil {
		return nil, err
	}
	preview, err := decodeArtworkPNG(data)
	if err != nil {
		return nil, err
	}
	if preview.Bounds() != original.Bounds() {
		return nil, artworkError("the saved Tiled preview has different dimensions from its source")
	}
	before, after := artworkCell(original, original.Bounds()), artworkCell(preview, preview.Bounds())
	for i := 0; i < len(before.Pix); i += 4 {
		if !bytes.Equal(before.Pix[i:i+4], after.Pix[i:i+4]) {
			return &color.NRGBA{R: before.Pix[i], G: before.Pix[i+1], B: before.Pix[i+2]}, nil
		}
	}
	return nil, artworkError("Choose the original Tiled definition to recover this import's transparent color.")
}

func normalizedTilesetCell(source image.Image, bounds image.Rectangle, key *color.NRGBA) *image.NRGBA {
	cell := artworkCell(source, bounds)
	if key != nil {
		applyTiledTransparency(cell, *key)
	}
	return cell
}

func recoverTiledDefinition(path string, pack ArtworkImport, original image.Image, definition *TilesetDefinition) (ArtworkImport, *color.NRGBA, error) {
	fail := func(err error) (ArtworkImport, *color.NRGBA, error) { return ArtworkImport{}, nil, err }
	if !pack.isTiledSheet() {
		return fail(artworkError("only a Tiled import can use an original tileset definition"))
	}
	sheet, err := readTiledSheet(original, ImportArtworkInput{Manifest: definition.Data, ManifestName: definition.Name}, false)
	if err != nil {
		return fail(err)
	}
	mismatch := artworkError("the original Tiled definition does not match the saved import")
	if len(sheet.cuts) != len(pack.Assets) || (pack.TileSheet != nil && *pack.TileSheet != *sheet.layout) {
		return fail(mismatch)
	}
	if pack.TransparentColor != "" {
		savedKey, err := parseTiledTransparency(pack.TransparentColor)
		if err != nil || sheet.transparent == nil || *savedKey != *sheet.transparent {
			return fail(mismatch)
		}
	}
	if pack.SheetPreview != "" {
		if sheet.transparent == nil {
			return fail(mismatch)
		}
		data, err := readArtworkBlob(path, pack.SheetPreview)
		if err != nil {
			return fail(err)
		}
		preview, err := decodeArtworkPNG(data)
		if err != nil {
			return fail(err)
		}
		if preview.Bounds() != original.Bounds() ||
			!bytes.Equal(artworkCell(preview, preview.Bounds()).Pix, normalizedTilesetCell(original, original.Bounds(), sheet.transparent).Pix) {
			return fail(mismatch)
		}
	}

	pack.TileSheet = sheet.layout
	cells, err := pack.updateCells(original.Bounds().Size())
	if err != nil {
		return fail(err)
	}
	cutBounds := make(map[image.Rectangle]bool, len(sheet.cuts))
	for _, cut := range sheet.cuts {
		cutBounds[cut.bounds] = true
	}
	decoded := make(map[string][]byte)
	for _, asset := range pack.Assets {
		cell := cells[asset.ID]
		if !cutBounds[cell.bounds] {
			return fail(mismatch)
		}
		if pixels, ok := decoded[asset.Image]; ok {
			if !bytes.Equal(pixels, normalizedTilesetCell(original, cell.bounds, sheet.transparent).Pix) {
				return fail(mismatch)
			}
			continue
		}
		data, err := readArtworkBlob(path, asset.Image)
		if err != nil {
			return fail(err)
		}
		saved, err := decodeArtworkPNG(data)
		if err != nil {
			return fail(err)
		}
		pixels := artworkCell(saved, saved.Bounds()).Pix
		if !bytes.Equal(pixels, normalizedTilesetCell(original, cell.bounds, sheet.transparent).Pix) {
			return fail(mismatch)
		}
		decoded[asset.Image] = pixels
	}
	return pack, sheet.transparent, nil
}

// Keep unrecognized project metadata and unchanged tile records in place.
func updateTilesetRecord(data json.RawMessage, pack ArtworkImport, changes map[string]int, recoveredLayout bool) ([]byte, error) {
	updated, _, err := editManifestArray(Project{}, data, "assets", func(_ Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		for i, asset := range pack.Assets {
			if _, ok := changes[asset.ID]; !ok {
				continue
			}
			var err error
			entries[i], err = updateTilesetField(entries[i], "image", asset.Image)
			if err != nil {
				return nil, "", err
			}
		}
		return entries, "", nil
	})
	if err != nil {
		return nil, err
	}
	if recoveredLayout {
		updated, err = updateTilesetField(updated, "tileSheet", pack.TileSheet)
		if err != nil {
			return nil, err
		}
	}
	if pack.SheetPreview != "" {
		updated, err = updateTilesetField(updated, "tileSheetPreview", pack.SheetPreview)
		if err != nil {
			return nil, err
		}
	}
	if pack.TransparentColor != "" {
		updated, err = updateTilesetField(updated, "tiledTransparentColor", pack.TransparentColor)
		if err != nil {
			return nil, err
		}
	}
	return updateTilesetField(updated, "source", pack.Source)
}

func updateTilesetField(data []byte, field string, value any) ([]byte, error) {
	start, end, _, err := manifestFieldSpan(data, field)
	if err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	return replaceManifestField(data, field, start, end, encoded), nil
}
