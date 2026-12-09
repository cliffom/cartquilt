package project

import (
	"encoding/json"
	"slices"
)

type ArtworkUsage struct {
	SceneID      string `json:"sceneId"`
	Name         string `json:"name"`
	PaintedCells int    `json:"paintedCells"`
	Actors       int    `json:"actors"`
}

type ArtworkImportSummary struct {
	PackID      string            `json:"packId"`
	Name        string            `json:"name"`
	AssetCount  int               `json:"assetCount"`
	UsedBy      []ArtworkUsage    `json:"usedBy"`
	TerrainSets []TiledTerrainSet `json:"terrainSets,omitempty"`
	TileSheet   *ArtworkSheet     `json:"tileSheet,omitempty"`
}

type ArtworkImportInUse struct {
	UsedBy []ArtworkUsage `json:"usedBy"`
}

func (*ArtworkImportInUse) Error() string {
	return "Remove the placements that use this import before deleting it."
}

func ArtworkImportSummaries(p Project) []ArtworkImportSummary {
	imports := make([]ArtworkImportSummary, len(p.ArtworkImports))
	packByAsset := make(map[string]int)
	for i, pack := range p.ArtworkImports {
		imports[i] = ArtworkImportSummary{
			PackID: pack.ID, Name: pack.Name, AssetCount: len(pack.Assets), UsedBy: []ArtworkUsage{},
			TerrainSets: pack.TerrainSets, TileSheet: pack.TileSheet,
		}
		for _, asset := range pack.Assets {
			packByAsset[asset.ID] = i
		}
	}
	for _, scene := range p.Scenes {
		byPack := make(map[int]ArtworkUsage)
		for _, layer := range scene.TileLayers {
			for _, tile := range layer.Tiles {
				if i, ok := packByAsset[tile.Tile]; ok {
					usage := byPack[i]
					usage.PaintedCells += tile.Width * tile.Height
					byPack[i] = usage
				}
			}
		}
		for _, actor := range scene.Actors {
			if i, ok := packByAsset[actor.Sprite]; ok {
				usage := byPack[i]
				usage.Actors++
				byPack[i] = usage
			}
		}
		for i, usage := range byPack {
			usage.SceneID, usage.Name = scene.ID, scene.Name
			imports[i].UsedBy = append(imports[i].UsedBy, usage)
		}
	}
	return imports
}

type DeleteArtworkImportInput struct {
	PackID       string `json:"packId"`
	BaseRevision string `json:"baseRevision"`
}

func DeleteArtworkImport(path string, in DeleteArtworkImportInput) (Snapshot, error) {
	result, err := writeManifestArray(path, in.BaseRevision, "artworkImports", func(_ string, current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.ArtworkImports, func(pack ArtworkImport) bool { return pack.ID == in.PackID })
		if index < 0 {
			return nil, "", artworkError("choose a saved artwork import")
		}
		if usage := ArtworkImportSummaries(current)[index].UsedBy; len(usage) > 0 {
			return nil, "", &ArtworkImportInUse{UsedBy: usage}
		}
		// Content-addressed PNGs can be shared by other imports and manifests in
		// this directory. Removing the catalog entry makes its asset IDs unavailable.
		return slices.Delete(entries, index, index+1), "", nil
	})
	return result.Snapshot, err
}
