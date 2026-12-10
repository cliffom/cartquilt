package project

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"io"
	"io/fs"
	"os"
	"strings"
)

type tiledRecord map[string]any

func tiledProperties(values ...string) []tiledRecord {
	properties := make([]tiledRecord, 0, len(values)/2)
	for i := 0; i < len(values); i += 2 {
		properties = append(properties, tiledRecord{"name": values[i], "type": "string", "value": values[i+1]})
	}
	return properties
}

func exportAssetPNG(path string, saved Project, web fs.FS, kind, id string) ([]byte, error) {
	for _, asset := range starterArtwork {
		if asset.Kind == kind && asset.ID == id {
			name := id
			if id == starterCourier {
				name = "courier"
			}
			return fs.ReadFile(web, "starter/"+name+".png")
		}
	}
	if asset, ok := findImportedArtwork(saved, id); ok {
		return readArtworkBlob(path, asset.Image)
	}
	var file *os.File
	var err error
	if name, ok := strings.CutPrefix(id, kind+":"); ok {
		file, err = openLooseArtwork(path, kind, name)
	} else {
		file, err = openProjectPNG(path, "", id)
	}
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return io.ReadAll(file)
}

func ExportTiledScene(path, id string, web fs.FS) ([]byte, error) {
	saved, err := loadManifest(path)
	if err != nil {
		return nil, err
	}
	return ExportSavedScene(saved, id, "tiled", web)
}

func ExportSavedScene(saved Saved, id, format string, web fs.FS) ([]byte, error) {
	for _, scene := range saved.Project.Scenes {
		if scene.ID == id {
			if format == "gbdk" {
				return exportGBDKScene(saved.Revision, scene)
			}
			if format != "tiled" {
				return nil, fmt.Errorf("%w: choose tiled or gbdk", ErrInvalidInput)
			}
			return exportTiledScene(saved.Path, saved.Snapshot, scene, web)
		}
	}
	return nil, ErrSceneNotFound
}

func exportTiledScene(path string, saved Snapshot, scene Scene, web fs.FS) ([]byte, error) {
	archive := newTiledArchive()
	if err := archive.writeScene(path, saved, scene, web, nil); err != nil {
		return nil, err
	}
	return archive.finish()
}

type TiledWorldInput struct {
	BaseRevision string   `json:"baseRevision"`
	SceneIDs     []string `json:"sceneIds"`
}

type tiledWorldScene struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Map       string     `json:"map"`
	World     Point      `json:"world"`
	Entrances []Entrance `json:"entrances"`
	Exits     []Exit     `json:"exits"`
}

type tiledWorldConnection struct {
	SceneID             string      `json:"sceneId"`
	ExitID              string      `json:"exitId"`
	Destination         Destination `json:"destination"`
	SourceIncluded      bool        `json:"sourceIncluded"`
	DestinationIncluded bool        `json:"destinationIncluded"`
}

type tiledWorldManifest struct {
	Version     int                    `json:"version"`
	ProjectID   string                 `json:"projectId"`
	Revision    string                 `json:"revision"`
	Scenes      []tiledWorldScene      `json:"scenes"`
	Connections []tiledWorldConnection `json:"connections"`
}

func ExportTiledWorld(saved Saved, input TiledWorldInput, web fs.FS) ([]byte, error) {
	if saved.Revision != input.BaseRevision {
		return nil, ErrStaleRevision
	}
	if len(input.SceneIDs) == 0 {
		return nil, fmt.Errorf("%w: select at least one scene", ErrInvalidInput)
	}
	known := make(map[string]bool, len(saved.Project.Scenes))
	for _, scene := range saved.Project.Scenes {
		known[scene.ID] = true
	}
	selected := make(map[string]bool, len(input.SceneIDs))
	for _, id := range input.SceneIDs {
		if !known[id] || selected[id] {
			return nil, fmt.Errorf("%w: unknown or repeated scene ID %q", ErrInvalidInput, id)
		}
		selected[id] = true
	}
	archive := newTiledArchive()
	images := make(map[string]string)
	manifest := tiledWorldManifest{
		Version: 1, ProjectID: saved.Project.ID, Revision: saved.Revision,
		Scenes: []tiledWorldScene{}, Connections: []tiledWorldConnection{},
	}
	for _, scene := range saved.Project.Scenes {
		included := selected[scene.ID]
		if included {
			if err := archive.writeScene(saved.Path, saved.Snapshot, scene, web, images); err != nil {
				return nil, err
			}
			manifest.Scenes = append(manifest.Scenes, tiledWorldScene{
				scene.ID, scene.Name, scene.ID + ".tmj", scene.World,
				append([]Entrance{}, scene.Entrances...), append([]Exit{}, scene.Exits...),
			})
		}
		for _, exit := range scene.Exits {
			destinationIncluded := selected[exit.Destination.SceneID]
			if included || destinationIncluded {
				manifest.Connections = append(manifest.Connections, tiledWorldConnection{
					scene.ID, exit.ID, exit.Destination, included, destinationIncluded,
				})
			}
		}
	}
	if err := archive.writeJSON("manifest.json", manifest); err != nil {
		return nil, err
	}
	return archive.finish()
}

type tiledArchive struct {
	output bytes.Buffer
	zip    *zip.Writer
}

func newTiledArchive() *tiledArchive {
	archive := &tiledArchive{}
	archive.zip = zip.NewWriter(&archive.output)
	return archive
}

func (archive *tiledArchive) finish() ([]byte, error) {
	if err := archive.zip.Close(); err != nil {
		return nil, err
	}
	return archive.output.Bytes(), nil
}

func (archive *tiledArchive) writeFile(name string, data []byte) error {
	entry, err := archive.zip.Create(name)
	if err != nil {
		return err
	}
	_, err = entry.Write(data)
	return err
}

func (archive *tiledArchive) writeJSON(name string, data any) error {
	encoded, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}
	return archive.writeFile(name, encoded)
}

func (archive *tiledArchive) writeScene(path string, saved Snapshot, scene Scene, web fs.FS, sharedImages map[string]string) error {
	writeImage := func(name string, data []byte) (string, error) {
		if sharedImages != nil {
			digest := artworkDigest(data)
			if shared, ok := sharedImages[digest]; ok {
				return shared, nil
			}
			name = "images/" + digest + ".png"
			sharedImages[digest] = name
		}
		return name, archive.writeFile(name, data)
	}
	layers := []tiledRecord{}
	addLayer := func(layer tiledRecord) {
		layer["id"] = len(layers) + 1
		layer["x"], layer["y"], layer["opacity"] = 0, 0, 1
		layers = append(layers, layer)
	}
	if scene.Art != "" {
		data, err := exportAssetPNG(path, saved.Project, web, "background", scene.Art)
		if err != nil {
			return fmt.Errorf("export background %s: %w", scene.Art, err)
		}
		imagePath, err := writeImage("images/background.png", data)
		if err != nil {
			return err
		}
		addLayer(tiledRecord{"name": "Background", "type": "imagelayer", "visible": true, "image": imagePath})
	}
	tileImages := []tiledRecord{}
	gids := map[string]int{}
	maxWidth, maxHeight := pixelsPerTile, pixelsPerTile
	addAsset := func(kind, id string) (int, error) {
		if gid, ok := gids[id]; ok {
			return gid, nil
		}
		data, err := exportAssetPNG(path, saved.Project, web, kind, id)
		if err != nil {
			return 0, fmt.Errorf("export asset %s: %w", id, err)
		}
		config, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return 0, fmt.Errorf("export asset %s: invalid PNG", id)
		}
		index := len(tileImages)
		imagePath, err := writeImage(fmt.Sprintf("images/asset-%d.png", index), data)
		if err != nil {
			return 0, err
		}
		tileImages = append(tileImages, tiledRecord{
			"id": index, "image": imagePath, "imagewidth": config.Width, "imageheight": config.Height,
			"properties": tiledProperties("cartquiltAssetId", id),
		})
		maxWidth, maxHeight = max(maxWidth, config.Width), max(maxHeight, config.Height)
		gids[id] = index + 1
		return index + 1, nil
	}
	for _, layer := range scene.TileLayers {
		data := make([]int, scene.Width*scene.Height)
		for _, region := range layer.Tiles {
			gid, err := addAsset("tile", region.Tile)
			if err != nil {
				return err
			}
			for y := region.Y; y < region.Y+region.Height; y++ {
				for x := region.X; x < region.X+region.Width; x++ {
					data[y*scene.Width+x] = gid
				}
			}
		}
		addLayer(tiledRecord{"name": layer.Name, "type": "tilelayer", "visible": !layer.Hidden, "data": data, "width": scene.Width, "height": scene.Height,
			"properties": tiledProperties("cartquiltLayerId", layer.ID)})
	}
	nextObject := 1
	object := func(name, kind string, x, y, width, height int, properties ...string) tiledRecord {
		item := tiledRecord{"id": nextObject, "name": name, "type": kind, "x": x, "y": y, "width": width, "height": height, "rotation": 0, "visible": true,
			"properties": tiledProperties(properties...)}
		nextObject++
		return item
	}
	addObjectLayer := func(name string, visible bool, objects []tiledRecord) {
		if len(objects) > 0 {
			addLayer(tiledRecord{"name": name, "type": "objectgroup", "draworder": "index", "visible": visible, "objects": objects})
		}
	}
	var actors, blockout, connections []tiledRecord
	for _, actor := range scene.Actors {
		gid, err := addAsset("sprite", actor.Sprite)
		if err != nil {
			return err
		}
		item := object(actor.Name, "actor", actor.X, actor.Y, actor.Width, actor.Height, "cartquiltId", actor.ID, "cartquiltSprite", actor.Sprite)
		item["gid"] = gid
		actors = append(actors, item)
	}
	addObjectLayer("Actors", true, actors)
	profile := DefaultMovementProfile
	if scene.Blockout != nil {
		profile = scene.Blockout.Profile
		for _, region := range scene.Blockout.Terrain {
			blockout = append(blockout, object(region.Kind, "terrain", region.X*pixelsPerTile, region.Y*pixelsPerTile, region.Width*pixelsPerTile, region.Height*pixelsPerTile,
				"cartquiltKind", region.Kind))
		}
		for _, marker := range scene.Blockout.Elements {
			blockout = append(blockout, object(marker.Label, "blockout", marker.X*pixelsPerTile, marker.Y*pixelsPerTile, marker.Width*pixelsPerTile, marker.Height*pixelsPerTile,
				"cartquiltId", marker.ID, "cartquiltKind", marker.Kind))
		}
		for _, region := range scene.Blockout.CollisionOverrides {
			blockout = append(blockout, object(region.Kind, "collision-override", region.X*pixelsPerTile, region.Y*pixelsPerTile, region.Width*pixelsPerTile, region.Height*pixelsPerTile,
				"cartquiltKind", region.Kind))
		}
	}
	addObjectLayer("Blockout", scene.Art == "" && len(gids) == 0, blockout)
	for _, entrance := range scene.Entrances {
		item := object(entrance.Name, "entrance", entrance.X*pixelsPerTile, entrance.Y*pixelsPerTile, 0, 0, "cartquiltId", entrance.ID)
		item["point"] = true
		connections = append(connections, item)
	}
	for _, exit := range scene.Exits {
		connections = append(connections, object(exit.Name, "exit", exit.X*pixelsPerTile, exit.Y*pixelsPerTile, exit.Width*pixelsPerTile, exit.Height*pixelsPerTile,
			"cartquiltId", exit.ID, "destinationScene", exit.Destination.SceneID, "destinationEntrance", exit.Destination.EntranceID))
	}
	addObjectLayer("Connections", false, connections)
	tilesets := []tiledRecord{}
	if len(tileImages) > 0 {
		tilesetPath := "artwork.tsj"
		if sharedImages != nil {
			tilesetPath = scene.ID + "-artwork.tsj"
		}
		if err := archive.writeJSON(tilesetPath, tiledRecord{"type": "tileset", "version": "1.10", "name": "Cartquilt artwork", "tilewidth": maxWidth, "tileheight": maxHeight,
			"tilecount": len(tileImages), "columns": 0, "objectalignment": "topleft", "tiles": tileImages}); err != nil {
			return err
		}
		tilesets = append(tilesets, tiledRecord{"firstgid": 1, "source": tilesetPath})
	}
	return archive.writeJSON(scene.ID+".tmj", tiledRecord{
		"type": "map", "version": "1.10", "orientation": "orthogonal", "renderorder": "right-down", "infinite": false,
		"width": scene.Width, "height": scene.Height, "tilewidth": pixelsPerTile, "tileheight": pixelsPerTile, "nextlayerid": len(layers) + 1,
		"nextobjectid": nextObject, "layers": layers, "tilesets": tilesets,
		"properties": tiledProperties("cartquiltProjectId", saved.Project.ID, "cartquiltSceneId", scene.ID, "cartquiltSceneName", scene.Name, "cartquiltRevision", saved.Revision, "movementProfile", profile),
	})
}
