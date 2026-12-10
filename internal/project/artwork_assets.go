package project

import (
	"fmt"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// TiledStamp associates a source tile with its Cartquilt cells in row-major order.
type TiledStamp struct {
	ID          int      `json:"id"`
	Width       int      `json:"width"`
	Height      int      `json:"height"`
	Cells       []string `json:"cells"`
	Probability *float64 `json:"probability,omitempty"`
}

type ArtworkAsset struct {
	Tiled      *TiledStamp `json:"tiled,omitempty"`
	Updatable  bool        `json:"updatable,omitempty"`
	PackID     string      `json:"packId,omitempty"`
	PackName   string      `json:"packName,omitempty"`
	SourceCell *Point      `json:"sourceCell,omitempty"`
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	Kind       string      `json:"kind"`
	Width      int         `json:"width"`
	Height     int         `json:"height"`
}

var starterArtwork = []ArtworkAsset{
	{ID: "floor", Name: "Floor", Kind: "tile", Width: pixelsPerTile, Height: pixelsPerTile},
	{ID: "wall", Name: "Wall", Kind: "tile", Width: pixelsPerTile, Height: pixelsPerTile},
	{ID: "doorway", Name: "Doorway", Kind: "tile", Width: pixelsPerTile, Height: pixelsPerTile},
	{ID: "rug", Name: "Rug", Kind: "tile", Width: pixelsPerTile, Height: pixelsPerTile},
	{ID: starterCourier, Name: "Courier", Kind: "sprite", Width: courierWidth, Height: courierHeight},
}

func artworkReference(kind, id string) bool {
	for _, asset := range starterArtwork {
		if asset.Kind == kind && asset.ID == id {
			return true
		}
	}
	name, ok := strings.CutPrefix(id, kind+":")
	return (ok && assetPattern.MatchString(name)) || managedArtworkID(kind, id)
}

func OpenArtworkFile(manifest, kind, name string) (*os.File, error) {
	path, err := canonicalPath(manifest)
	if err != nil {
		return nil, err
	}
	return openLooseArtwork(path, kind, name)
}

func openLooseArtwork(manifest, kind, name string) (*os.File, error) {
	if kind != "tile" && kind != "sprite" {
		return nil, fs.ErrNotExist
	}
	return openProjectPNG(manifest, filepath.Join("assets", kind+"s"), name)
}

// Legacy scene images live alongside the resolved manifest. Loose library
// entries must be regular files; legacy links may resolve within the project.
func openProjectPNG(manifest, directory, name string) (*os.File, error) {
	if !assetPattern.MatchString(name) {
		return nil, fs.ErrNotExist
	}
	root, err := os.OpenRoot(filepath.Dir(manifest))
	if err != nil {
		return nil, err
	}
	defer root.Close()
	path := filepath.Join(directory, name)
	if directory == "" {
		// Root cannot follow absolute links, including ones into this project.
		// Only open the resolved target via the already-open project root.
		target, err := filepath.EvalSymlinks(filepath.Join(root.Name(), name))
		if err != nil {
			return nil, err
		}
		path, err = filepath.Rel(root.Name(), target)
		if err != nil || !filepath.IsLocal(path) {
			return nil, fs.ErrNotExist
		}
	}
	before, err := root.Lstat(path)
	if err != nil || !before.Mode().IsRegular() {
		return nil, fs.ErrNotExist
	}
	file, err := root.Open(path)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || !os.SameFile(before, info) {
		file.Close()
		return nil, fs.ErrNotExist
	}
	return file, nil
}

func resolveArtworkAsset(manifest string, current Project, kind, id string) (ArtworkAsset, error) {
	if managedArtworkID(kind, id) {
		if asset, ok := findImportedArtwork(current, id); ok {
			if _, err := readArtworkBlob(manifest, asset.Image); err == nil {
				return asset.ArtworkAsset, nil
			}
		}
		return ArtworkAsset{}, artworkError("the imported artwork is unavailable or has changed on disk")
	}
	for _, asset := range starterArtwork {
		if asset.Kind == kind && asset.ID == id {
			return asset, nil
		}
	}
	name, ok := strings.CutPrefix(id, kind+":")
	if !ok {
		return ArtworkAsset{}, artworkError("choose an asset from the project library")
	}
	file, err := openLooseArtwork(manifest, kind, name)
	if err != nil {
		return ArtworkAsset{}, artworkError("the artwork file is unavailable")
	}
	defer file.Close()
	config, err := png.DecodeConfig(file)
	if err != nil || config.Width < 1 || config.Height < 1 ||
		config.Width > maxSceneTiles*pixelsPerTile || config.Height > maxSceneTiles*pixelsPerTile ||
		(kind == "tile" && (config.Width != pixelsPerTile || config.Height != pixelsPerTile)) {
		return ArtworkAsset{}, artworkError("use an 8×8 PNG for a tile or a PNG within the scene size for a sprite")
	}
	label := strings.NewReplacer("-", " ", "_", " ").Replace(strings.TrimSuffix(name, ".png"))
	return ArtworkAsset{ID: id, Name: label, Kind: kind, Width: config.Width, Height: config.Height}, nil
}

// ArtworkAssetFilter narrows only the asset rows of a saved catalog.
type ArtworkAssetFilter struct {
	PackID *string `json:"packId,omitempty" jsonschema:"Stable import pack ID from the unfiltered catalog."`
	Kind   *string `json:"kind,omitempty" jsonschema:"Asset kind: tile or sprite."`
}

func (filter ArtworkAssetFilter) List(current Saved) ([]ArtworkAsset, error) {
	if filter.Kind != nil && *filter.Kind != "tile" && *filter.Kind != "sprite" {
		return nil, fmt.Errorf("unknown artwork kind %q: use tile or sprite", *filter.Kind)
	}
	packs := current.Project.ArtworkImports
	assets := []ArtworkAsset{}
	matchesKind := func(kind string) bool {
		return filter.Kind == nil || kind == *filter.Kind
	}
	if filter.PackID != nil {
		i := slices.IndexFunc(packs, func(pack ArtworkImport) bool {
			return pack.ID == *filter.PackID
		})
		if i < 0 {
			return nil, fmt.Errorf("unknown artwork pack ID %q", *filter.PackID)
		}
		packs = packs[i : i+1]
	} else {
		for _, asset := range starterArtwork {
			if matchesKind(asset.Kind) {
				assets = append(assets, asset)
			}
		}
	}
	for _, pack := range packs {
		updatable := pack.isTilesheet()
		for _, asset := range pack.Assets {
			if matchesKind(asset.Kind) {
				entry := asset.ArtworkAsset
				entry.PackID, entry.PackName, entry.Updatable = pack.ID, pack.Name, updatable
				assets = append(assets, entry)
			}
		}
	}
	if filter.PackID != nil {
		return assets, nil
	}
	root, err := os.OpenRoot(filepath.Dir(current.Path))
	if err != nil {
		return nil, err
	}
	defer root.Close()
	for _, kind := range []string{"tile", "sprite"} {
		if !matchesKind(kind) {
			continue
		}
		entries, err := fs.ReadDir(root.FS(), "assets/"+kind+"s")
		if os.IsNotExist(err) {
			continue
		}
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			if entry.Type().IsRegular() && assetPattern.MatchString(entry.Name()) {
				if asset, err := resolveArtworkAsset(current.Path, current.Project, kind, kind+":"+entry.Name()); err == nil {
					assets = append(assets, asset)
				}
			}
		}
	}
	return assets, nil
}

// IsImportedArtwork distinguishes managed URLs from loose files, which can be
// served without loading any manifest metadata.
func IsImportedArtwork(kind, name string) bool {
	return (kind == "tile" || kind == "sprite") && managedArtworkID(kind, kind+":"+name)
}

// ReadImportedArtwork resolves the asset in this validated saved snapshot. Blob
// bytes are read and checked against their digest on each request, not cached.
func (saved Saved) ReadImportedArtwork(kind, name string) ([]byte, error) {
	if !IsImportedArtwork(kind, name) {
		return nil, fs.ErrNotExist
	}
	asset, ok := findImportedArtwork(saved.Project, kind+":"+name)
	if !ok {
		return nil, fs.ErrNotExist
	}
	return readArtworkBlob(saved.Path, asset.Image)
}

// OpenSceneImage serves only legacy images referenced by these saved scenes.
func (saved Saved) OpenSceneImage(name string) (*os.File, error) {
	for _, scene := range saved.Project.Scenes {
		if scene.Art == name {
			return openProjectPNG(saved.Path, "", name)
		}
		for _, actor := range scene.Actors {
			if actor.Sprite == name {
				return openProjectPNG(saved.Path, "", name)
			}
		}
	}
	return nil, fs.ErrNotExist
}
