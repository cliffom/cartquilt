package project

import (
	"slices"
	"sort"
)

const (
	maxRandomArtworkChoices = 64
	maxRandomArtworkWeight  = 1000
)

type RandomArtworkBrush struct {
	Choices []RandomArtworkChoice `json:"choices" jsonschema:"Ordered choices of equally sized tiles or Tiled stamps. Provide 2–64 distinct asset IDs."`
}

type RandomArtworkChoice struct {
	Tile   string `json:"tile" jsonschema:"Tile or Tiled stamp ID from list_artwork."`
	Weight *int   `json:"weight,omitempty" jsonschema:"Relative integer weight from 0 to 1000. Defaults to 1. Zero excludes the choice."`
}

type weightedArtworkStamp struct {
	cells []string
	upper int
}

// PreviewRandomArtwork computes a stroke against a saved revision without writing it.
func PreviewRandomArtwork(saved Saved, sceneID, revision, layerID string, positions []Point, brush RandomArtworkBrush) (TileLayer, error) {
	if revision == "" || revision != saved.Revision {
		return TileLayer{}, ErrStaleRevision
	}
	for _, scene := range saved.Project.Scenes {
		if scene.ID != sceneID {
			continue
		}
		layers, err := editTileLayers(saved.Path, saved.Project, scene, ArtworkEdit{
			Op: "paint-random", LayerID: layerID, Positions: positions, Random: &brush,
		})
		if err != nil {
			return TileLayer{}, err
		}
		index := slices.IndexFunc(layers, func(layer TileLayer) bool { return layer.ID == layerID })
		return layers[index], nil
	}
	return TileLayer{}, ErrSceneNotFound
}

func paintRandomArtwork(path string, current Project, scene Scene, layer *TileLayer, edit ArtworkEdit) error {
	if edit.Random == nil || len(edit.Positions) == 0 || edit.Position != nil || edit.Area != nil {
		return artworkError("provide random choices and the stroke positions")
	}
	choices := edit.Random.Choices
	if len(choices) < 2 || len(choices) > maxRandomArtworkChoices {
		return artworkError("choose 2 to 64 tiles or stamps")
	}
	var footprint TiledStamp
	var total int
	seen := make(map[string]bool, len(choices))
	variants := make([]weightedArtworkStamp, 0, len(choices))
	for _, choice := range choices {
		if seen[choice.Tile] {
			return artworkError("select each random brush tile only once")
		}
		seen[choice.Tile] = true
		weight := 1
		if choice.Weight != nil {
			weight = *choice.Weight
		}
		if weight < 0 || weight > maxRandomArtworkWeight {
			return artworkError("random brush weights must be integers from 0 to 1000")
		}
		asset, err := resolveArtworkAsset(path, current, "tile", choice.Tile)
		if err != nil {
			return err
		}
		stamp := TiledStamp{Width: 1, Height: 1, Cells: []string{asset.ID}}
		if asset.Tiled != nil {
			stamp = *asset.Tiled
			for _, cell := range stamp.Cells[1:] {
				if _, err := resolveArtworkAsset(path, current, "tile", cell); err != nil {
					return err
				}
			}
		}
		if footprint.Width == 0 {
			footprint = stamp
		} else if footprint.Width != stamp.Width || footprint.Height != stamp.Height {
			return artworkError("choose tiles or stamps with the same footprint")
		}
		if weight > 0 {
			total += weight
			variants = append(variants, weightedArtworkStamp{stamp.Cells, total})
		}
	}
	if total == 0 {
		return artworkError("give at least one choice a positive weight")
	}
	return paintStampStroke(scene, layer, edit.Positions, footprint, func(p Point) []string {
		draw := int(((artworkPositionHash(p) >> 32) * uint64(total)) >> 32)
		index := sort.Search(len(variants), func(i int) bool { return draw < variants[i].upper })
		return variants[index].cells
	})
}
