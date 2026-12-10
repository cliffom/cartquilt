package project

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	maxImportedPixels = 16 * 1024 * 1024
	maxImportedTiles  = 4096
	artworkBlobDir    = "assets/imports"
)

var pngDigest = regexp.MustCompile("^[a-f0-9]{64}$")
var importedArtworkID = regexp.MustCompile(fmt.Sprintf("^asset-[a-f0-9]{%d}$", 2*objectIDBytes))
var artworkImportID = regexp.MustCompile(fmt.Sprintf("^import-[a-f0-9]{%d}$", 2*objectIDBytes))

type ArtworkImport struct {
	TerrainSets      []TiledTerrainSet `json:"terrainSets,omitempty"`
	TileSheet        *ArtworkSheet     `json:"tileSheet,omitempty"`
	TransparentColor string            `json:"tiledTransparentColor,omitempty"`
	SheetPreview     string            `json:"tileSheetPreview,omitempty"`
	ID               string            `json:"id"`
	Name             string            `json:"name"`
	Source           string            `json:"source"`
	Atlas            json.RawMessage   `json:"gbcAtlas,omitempty"`
	Assets           []ImportedArtwork `json:"assets"`
}

type ImportedArtwork struct {
	ArtworkAsset
	Image  string `json:"image"`
	Region string `json:"region,omitempty"`
}

type ImportArtworkInput struct {
	BaseRevision string
	ImportID     string
	Kind         string
	PNGName      string
	PNG          []byte
	Manifest     []byte
	ManifestName string
}

type artworkCut struct {
	name   string
	kind   string
	bounds image.Rectangle
	region string
}

func managedArtworkID(kind, id string) bool {
	name, ok := strings.CutPrefix(id, kind+":")
	return ok && importedArtworkID.MatchString(name)
}

func validateArtworkImports(imports []ArtworkImport) error {
	ids := map[string]bool{}
	for _, pack := range imports {
		if !idPattern.MatchString(pack.ID) || ids[pack.ID] || pack.Name == "" || !pngDigest.MatchString(pack.Source) || len(pack.Assets) == 0 {
			return artworkError("invalid artwork import")
		}
		ids[pack.ID] = true
		if err := validateTiledTerrainSets(pack, ids); err != nil {
			return err
		}
		if err := validateTiledStamps(pack.Assets); err != nil {
			return err
		}
		if err := validateArtworkSheet(pack); err != nil {
			return err
		}
		if pack.TransparentColor != "" {
			if _, err := parseTiledTransparency(pack.TransparentColor); err != nil || pack.SheetPreview == "" {
				return artworkError("invalid Tiled transparent color")
			}
		}
		if pack.SheetPreview != "" && (pack.TileSheet == nil || !pngDigest.MatchString(pack.SheetPreview)) {
			return artworkError("invalid artwork sheet preview")
		}
		for _, asset := range pack.Assets {
			if (asset.Kind != "tile" && asset.Kind != "sprite") || !managedArtworkID(asset.Kind, asset.ID) ||
				ids[asset.ID] || !pngDigest.MatchString(asset.Image) || asset.Name == "" ||
				asset.Width < 1 || asset.Height < 1 || asset.Width > maxSceneTiles*pixelsPerTile || asset.Height > maxSceneTiles*pixelsPerTile ||
				(asset.Kind == "tile" && (asset.Width != pixelsPerTile || asset.Height != pixelsPerTile)) {
				return artworkError("invalid imported artwork entry")
			}
			if p := asset.SourceCell; p != nil && (asset.Kind != "tile" || p.X < 0 || p.Y < 0 || p.X >= maxSceneTiles || p.Y >= maxSceneTiles) {
				return artworkError("invalid tile source coordinates")
			}
			ids[asset.ID] = true
		}
	}
	return nil
}

func findImportedArtwork(project Project, id string) (ImportedArtwork, bool) {
	for _, pack := range project.ArtworkImports {
		for _, asset := range pack.Assets {
			if asset.ID == id {
				return asset, true
			}
		}
	}
	return ImportedArtwork{}, false
}

func artworkDigest(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

func readArtworkBlob(path, digest string) ([]byte, error) {
	if !pngDigest.MatchString(digest) {
		return nil, fs.ErrNotExist
	}
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, err
	}
	defer root.Close()
	data, err := root.ReadFile(artworkBlobDir + "/" + digest + ".png")
	if err != nil {
		return nil, err
	}
	if artworkDigest(data) != digest {
		return nil, artworkError("the imported artwork file changed on disk")
	}
	return data, nil
}

func writeArtworkBlobs(path string, blobs map[string][]byte) error {
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return err
	}
	defer root.Close()
	if err := root.MkdirAll(artworkBlobDir, privateFolderMode); err != nil {
		return err
	}
	for digest, data := range blobs {
		target := artworkBlobDir + "/" + digest + ".png"
		saved, err := root.ReadFile(target)
		if err == nil {
			if artworkDigest(saved) != digest {
				return artworkError("an imported artwork file changed on disk")
			}
			continue
		}
		if !os.IsNotExist(err) {
			return err
		}
		temp := artworkBlobDir + "/" + newObjectID("pending")
		file, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, privateFileMode)
		if err != nil {
			return err
		}
		_, writeErr := file.Write(data)
		closeErr := file.Close()
		if writeErr != nil || closeErr != nil {
			root.Remove(temp)
			if writeErr != nil {
				return writeErr
			}
			return closeErr
		}
		if err := root.Rename(temp, target); err != nil {
			root.Remove(temp)
			return err
		}
	}
	return nil
}

func ImportArtwork(path string, input ImportArtworkInput) (Snapshot, error) {
	importID := input.ImportID
	if importID == "" {
		importID = newObjectID("import")
	} else if !artworkImportID.MatchString(importID) {
		return Snapshot{}, artworkError("invalid artwork import ID")
	}
	img, err := decodeArtworkPNG(input.PNG)
	if err != nil {
		return Snapshot{}, err
	}
	width, height := img.Bounds().Dx(), img.Bounds().Dy()
	name := strings.TrimSpace(strings.TrimSuffix(filepath.Base(input.PNGName), filepath.Ext(input.PNGName)))
	if name == "" {
		name = "Artwork"
	}
	var cuts []artworkCut
	var tiled tiledArtwork
	pack := ArtworkImport{ID: importID, Name: name, Source: artworkDigest(input.PNG)}
	switch input.Kind {
	case "tiles":
		if width%pixelsPerTile != 0 || height%pixelsPerTile != 0 ||
			width/pixelsPerTile*(height/pixelsPerTile) > maxImportedTiles {
			return Snapshot{}, artworkError("the tile sheet must contain up to 4096 complete 8×8 tiles")
		}
		cuts = gridCuts(name, img.Bounds())
		pack.TileSheet = gridArtworkSheet(width, height)
	case "sprite":
		cuts = []artworkCut{{name: name, kind: "sprite", bounds: img.Bounds()}}
	case "tiled":
		tiled, err = readTiledSheet(img, input, true)
		if err != nil {
			return Snapshot{}, err
		}
		cuts, pack.Name = tiled.cuts, tiled.name
		pack.TileSheet = tiled.layout
	case "gbc-atlas":
		cuts, name, err = readGBCAtlas(img, input.PNGName, input.Manifest)
		if err != nil {
			return Snapshot{}, err
		}
		pack.Name = name
		pack.Atlas = input.Manifest
		for _, cut := range cuts {
			if cut.kind == "tile" {
				pack.TileSheet = gridArtworkSheet(width, height)
				break
			}
		}
	default:
		return Snapshot{}, artworkError("choose a tilesheet, sprite, GBC atlas, or Tiled tileset")
	}
	blobs := map[string][]byte{pack.Source: input.PNG}
	if tiled.transparent != nil {
		pack.TransparentColor = hex.EncodeToString([]byte{tiled.transparent.R, tiled.transparent.G, tiled.transparent.B})
		sheet := artworkCell(img, img.Bounds())
		applyTiledTransparency(sheet, *tiled.transparent)
		preview, err := encodeArtworkCell(sheet)
		if err != nil {
			return Snapshot{}, err
		}
		pack.SheetPreview = artworkDigest(preview)
		blobs[pack.SheetPreview] = preview
	}
	for _, cut := range cuts {
		digest := pack.Source
		if cut.bounds != img.Bounds() || tiled.transparent != nil {
			cell := artworkCell(img, cut.bounds)
			if tiled.transparent != nil {
				applyTiledTransparency(cell, *tiled.transparent)
			}
			data, err := encodeArtworkCell(cell)
			if err != nil {
				return Snapshot{}, err
			}
			digest = artworkDigest(data)
			blobs[digest] = data
		}
		asset := ArtworkAsset{ID: cut.kind + ":" + newObjectID("asset"), Name: cut.name, Kind: cut.kind, Width: cut.bounds.Dx(), Height: cut.bounds.Dy()}
		if input.Kind != "tiled" && asset.Kind == "tile" && cut.bounds.Min.X%pixelsPerTile == 0 && cut.bounds.Min.Y%pixelsPerTile == 0 {
			asset.SourceCell = &Point{X: cut.bounds.Min.X / pixelsPerTile, Y: cut.bounds.Min.Y / pixelsPerTile}
		}
		pack.Assets = append(pack.Assets, ImportedArtwork{ArtworkAsset: asset, Image: digest, Region: cut.region})
	}
	offset := 0
	for _, stamp := range tiled.stamps {
		for i := range stamp.Cells {
			stamp.Cells[i] = pack.Assets[offset+i].ID
		}
		pack.Assets[offset].Tiled = &stamp
		offset += len(stamp.Cells)
	}
	pack.TerrainSets, err = importTiledTerrainSets(pack, tiled.sets, tiled.probabilities, tiled.stamps)
	if err != nil {
		return Snapshot{}, err
	}
	result, err := writeManifestArray(path, input.BaseRevision, "artworkImports", func(path string, current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		if err := validateArtworkImports(append(current.ArtworkImports, pack)); err != nil {
			return nil, "", err
		}
		entry, err := json.Marshal(pack)
		if err != nil {
			return nil, "", err
		}
		if err := writeArtworkBlobs(path, blobs); err != nil {
			return nil, "", err
		}
		return append(entries, entry), "", nil
	})
	return result.Snapshot, err
}

func gridCuts(name string, bounds image.Rectangle) []artworkCut {
	var cuts []artworkCut
	for y := bounds.Min.Y; y < bounds.Max.Y; y += pixelsPerTile {
		for x := bounds.Min.X; x < bounds.Max.X; x += pixelsPerTile {
			label := name
			if bounds.Dx() != pixelsPerTile || bounds.Dy() != pixelsPerTile {
				label = fmt.Sprintf("%s (%d, %d)", name, (x-bounds.Min.X)/pixelsPerTile+1, (y-bounds.Min.Y)/pixelsPerTile+1)
			}
			cuts = append(cuts, artworkCut{name: label, kind: "tile", bounds: image.Rect(x, y, x+pixelsPerTile, y+pixelsPerTile)})
		}
	}
	return cuts
}

func decodeArtworkPNG(data []byte) (image.Image, error) {
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width < 1 || config.Height < 1 ||
		config.Width > maxSceneTiles*pixelsPerTile || config.Height > maxSceneTiles*pixelsPerTile ||
		config.Width > maxImportedPixels/config.Height {
		return nil, artworkError("choose a valid PNG within the import size limit")
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, artworkError("could not decode the PNG")
	}
	return img, nil
}

func artworkCell(img image.Image, bounds image.Rectangle) *image.NRGBA {
	view := image.NewNRGBA(image.Rect(0, 0, bounds.Dx(), bounds.Dy()))
	draw.Draw(view, view.Bounds(), img, bounds.Min, draw.Src)
	return view
}

func encodeArtworkCell(cell *image.NRGBA) ([]byte, error) {
	var data bytes.Buffer
	err := png.Encode(&data, cell)
	return data.Bytes(), err
}
