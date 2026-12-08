package project

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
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
	Revision string          `json:"revision"`
	PackID   string          `json:"packId"`
	PackName string          `json:"packName"`
	Source   string          `json:"source"`
	Changes  []TilesetChange `json:"changes"`
}

func (pack ArtworkImport) isTilesheet() bool {
	return len(pack.Atlas) == 0 && len(pack.Assets) > 0 && !slices.ContainsFunc(pack.Assets, func(asset ImportedArtwork) bool {
		return asset.Kind != "tile" || asset.SourceCell == nil || asset.Region != ""
	})
}

// PrepareTilesetUpdate compares pixels at sheet coordinates and binds the review to
// the exact saved revision and replacement bytes. No files are written before apply.
func PrepareTilesetUpdate(path, baseRevision, packID string, data []byte) (TilesetUpdate, func() (Snapshot, error), error) {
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
		return TilesetUpdate{}, nil, artworkError(fmt.Sprintf("replacement is %d×%d pixels. Choose a %d×%d PNG to match the existing 8×8 tile grid", actual.X, actual.Y, grid.X, grid.Y))
	}
	if grid.X%pixelsPerTile != 0 || grid.Y%pixelsPerTile != 0 ||
		len(pack.Assets) != (grid.X/pixelsPerTile)*(grid.Y/pixelsPerTile) {
		return TilesetUpdate{}, nil, artworkError("the imported pack does not match its source grid")
	}
	pack.Assets = slices.Clone(pack.Assets)
	data = bytes.Clone(data)
	pack.Source = artworkDigest(data)
	blobs := map[string][]byte{pack.Source: data}
	review := TilesetUpdate{saved.Revision, pack.ID, pack.Name, pack.Source, []TilesetChange{}}
	seen := make(map[Point]bool, len(pack.Assets))
	changes := make(map[string]int)
	for i, asset := range pack.Assets {
		cell := *asset.SourceCell
		origin := image.Pt(cell.X*pixelsPerTile, cell.Y*pixelsPerTile)
		bounds := image.Rectangle{Min: origin, Max: origin.Add(image.Pt(pixelsPerTile, pixelsPerTile))}
		if seen[cell] || !bounds.In(original.Bounds()) {
			return TilesetUpdate{}, nil, artworkError("the imported pack does not match its source grid")
		}
		seen[cell] = true
		next := artworkCell(replacement, bounds)
		if bytes.Equal(artworkCell(original, bounds).Pix, next.Pix) {
			continue
		}
		encoded, err := encodeArtworkCell(next)
		if err != nil {
			return TilesetUpdate{}, nil, err
		}
		digest := artworkDigest(encoded)
		pack.Assets[i].Image = digest
		blobs[digest] = encoded
		changes[asset.ID] = len(review.Changes)
		review.Changes = append(review.Changes, TilesetChange{asset.ID, cell, []TilesetScene{}})
	}
	for _, scene := range saved.Project.Scenes {
		used := make(map[string]bool)
		for _, layer := range scene.TileLayers {
			for _, tile := range layer.Tiles {
				if i, ok := changes[tile.Tile]; ok && !used[tile.Tile] {
					review.Changes[i].Scenes = append(review.Changes[i].Scenes, TilesetScene{scene.ID, scene.Name})
					used[tile.Tile] = true
				}
			}
		}
	}
	return review, func() (Snapshot, error) {
		if len(review.Changes) == 0 {
			latest, err := Load(saved.Path)
			if err == nil && latest.Revision != baseRevision {
				err = ErrStaleRevision
			}
			return latest, err
		}
		result, err := writeManifestArray(saved.Path, baseRevision, "artworkImports", func(path string, _ Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
			entry, err := updateTilesetRecord(entries[index], pack, changes)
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

// Keep unrecognized project metadata and unchanged tile records in place.
func updateTilesetRecord(data json.RawMessage, pack ArtworkImport, changes map[string]int) ([]byte, error) {
	updated, _, err := editManifestArray(Project{}, data, "assets", func(_ Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		for i, asset := range pack.Assets {
			if _, ok := changes[asset.ID]; !ok {
				continue
			}
			var err error
			entries[i], err = updateTilesetDigest(entries[i], "image", asset.Image)
			if err != nil {
				return nil, "", err
			}
		}
		return entries, "", nil
	})
	if err != nil {
		return nil, err
	}
	return updateTilesetDigest(updated, "source", pack.Source)
}

func updateTilesetDigest(data []byte, field, digest string) ([]byte, error) {
	start, end, _, err := manifestFieldSpan(data, field)
	if err != nil {
		return nil, err
	}
	value, err := json.Marshal(digest)
	if err != nil {
		return nil, err
	}
	return replaceManifestField(data, field, start, end, value), nil
}
