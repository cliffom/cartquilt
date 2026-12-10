package project

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"math"
	"strconv"
	"strings"
)

type TiledTerrainSet struct {
	ID                 string                `json:"id"`
	Name               string                `json:"name"`
	Type               string                `json:"type"`
	Size               int                   `json:"size"`
	Colors             []string              `json:"colors"`
	ColorProbabilities []*float64            `json:"colorProbabilities,omitempty"`
	Variants           []TiledTerrainVariant `json:"variants"`
}

type TiledTerrainVariant struct {
	Tile     string        `json:"tile"`
	Wang     terrainWangID `json:"wang"`
	Excluded bool          `json:"excluded,omitempty"`
}

type terrainWangID [8]int

func (wang *terrainWangID) UnmarshalJSON(data []byte) error {
	var ids []int
	if err := json.Unmarshal(data, &ids); err != nil || len(ids) != len(wang) {
		return artworkError("a Tiled terrain rule must have eight Wang slots")
	}
	copy(wang[:], ids)
	return nil
}

type tiledTileProbability struct {
	ID          int      `json:"id" xml:"id,attr"`
	Probability *float64 `json:"probability" xml:"probability,attr"`
}

type tiledWangSet struct {
	Name   string `json:"name" xml:"name,attr"`
	Type   string `json:"type" xml:"type,attr"`
	Colors []struct {
		Name        string   `json:"name" xml:"name,attr"`
		Probability *float64 `json:"probability" xml:"probability,attr"`
	} `json:"colors" xml:"wangcolor"`
	Tiles []tiledWangTile `json:"wangtiles" xml:"wangtile"`
}

func (set *tiledWangSet) UnmarshalJSON(data []byte) error {
	type wangSet tiledWangSet
	var raw struct {
		*wangSet
		Corners json.RawMessage `json:"cornercolors"`
		Edges   json.RawMessage `json:"edgecolors"`
		Tiles   json.RawMessage `json:"wangtiles"`
	}
	raw.wangSet = (*wangSet)(set)
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	// Before the Terrain Set format, corner and edge colors had separate indexes.
	if len(raw.Tiles) == 0 || (set.Colors == nil && (raw.Corners != nil || raw.Edges != nil)) {
		return nil
	}
	return json.Unmarshal(raw.Tiles, &set.Tiles)
}

type tiledWangTile struct {
	ID     *int  `json:"tileid" xml:"tileid,attr"`
	IDs    []int `json:"wangid" xml:"-"`
	legacy bool
}

func (tile *tiledWangTile) UnmarshalXML(decoder *xml.Decoder, start xml.StartElement) error {
	var data struct {
		ID  *int   `xml:"tileid,attr"`
		IDs string `xml:"wangid,attr"`
	}
	if err := decoder.DecodeElement(&data, &start); err != nil {
		return err
	}
	tile.ID = data.ID
	if digits, ok := strings.CutPrefix(strings.TrimSpace(data.IDs), "0x"); ok {
		if _, err := strconv.ParseUint(digits, 16, 32); err != nil {
			return err
		}
		tile.legacy = true
		return nil
	}
	for _, field := range strings.Split(data.IDs, ",") {
		id, err := strconv.Atoi(strings.TrimSpace(field))
		if err != nil {
			return err
		}
		tile.IDs = append(tile.IDs, id)
	}
	return nil
}

func tiledTerrainSlot(setType string, slot int) bool {
	return setType == "mixed" || (setType == "edge" && slot%2 == 0) || (setType == "corner" && slot%2 == 1)
}

func validTiledProbability(p *float64) bool {
	return p == nil || (*p >= 0 && !math.IsInf(*p, 0))
}

func tiledProbability(p *float64) float64 {
	if p == nil {
		return 1
	}
	return *p
}

func (set TiledTerrainSet) excludesWang(wang terrainWangID) bool {
	if len(set.ColorProbabilities) == 0 {
		return false
	}
	for _, color := range wang {
		if color > 0 && tiledProbability(set.ColorProbabilities[color-1]) == 0 {
			return true
		}
	}
	return false
}

func importTiledTerrainSets(pack ArtworkImport, sets []tiledWangSet, stamps []TiledStamp) ([]TiledTerrainSet, error) {
	if len(sets) == 0 {
		return nil, nil
	}
	stampsBySourceID := make(map[int]TiledStamp, len(stamps))
	for _, stamp := range stamps {
		stampsBySourceID[stamp.ID] = stamp
	}
	result := make([]TiledTerrainSet, 0, len(sets))
	for i, source := range sets {
		if len(source.Tiles) == 0 || (source.Colors == nil && source.Tiles[0].legacy) {
			continue
		}
		set := TiledTerrainSet{
			ID: fmt.Sprintf("%s-terrain-%d", pack.ID, i+1), Name: strings.TrimSpace(source.Name),
			Type: source.Type, Size: stamps[0].Width,
			Colors: make([]string, 0, len(source.Colors)), Variants: make([]TiledTerrainVariant, 0, len(source.Tiles)),
		}
		if set.Name == "" {
			set.Name = fmt.Sprintf("Terrain set %d", i+1)
		}
		// Tiled defaults a missing type to mixed.
		if set.Type == "" {
			set.Type = "mixed"
		}
		for j, color := range source.Colors {
			name := strings.TrimSpace(color.Name)
			if name == "" {
				name = fmt.Sprintf("Terrain %d", j+1)
			}
			set.Colors = append(set.Colors, name)
			if !validTiledProbability(color.Probability) {
				return nil, artworkError("invalid Tiled probability for terrain " + name)
			}
			if color.Probability != nil {
				if set.ColorProbabilities == nil {
					set.ColorProbabilities = make([]*float64, len(source.Colors))
				}
				set.ColorProbabilities[j] = color.Probability
			}
		}
		for _, rule := range source.Tiles {
			if rule.ID == nil || len(rule.IDs) != 8 {
				return nil, artworkError("invalid Tiled terrain rule in " + set.Name)
			}
			stamp, ok := stampsBySourceID[*rule.ID]
			if !ok {
				return nil, artworkError("invalid Tiled terrain rule in " + set.Name)
			}
			variant := TiledTerrainVariant{Tile: stamp.Cells[0]}
			for slot, color := range rule.IDs {
				if color < 0 || color > len(set.Colors) || (color > 0 && !tiledTerrainSlot(set.Type, slot)) {
					return nil, artworkError("invalid Tiled terrain slot in " + set.Name)
				}
				variant.Wang[slot] = color
			}
			variant.Excluded = tiledProbability(stamp.Probability) == 0 || set.excludesWang(variant.Wang)
			set.Variants = append(set.Variants, variant)
		}
		result = append(result, set)
	}
	return result, nil
}

func validateTiledTerrainSets(pack ArtworkImport, ids map[string]bool) error {
	stamps := make(map[string]*TiledStamp)
	for _, asset := range pack.Assets {
		if asset.Tiled != nil {
			stamps[asset.ID] = asset.Tiled
		}
	}
	for _, set := range pack.TerrainSets {
		if !idPattern.MatchString(set.ID) || ids[set.ID] || !strings.HasPrefix(set.ID, pack.ID+"-") ||
			strings.TrimSpace(set.Name) == "" || (set.Type != "corner" && set.Type != "edge" && set.Type != "mixed") ||
			(set.Size != 1 && set.Size != 2) || len(set.Colors) == 0 || len(set.Colors) > 255 || len(set.Variants) == 0 {
			return artworkError("invalid Tiled terrain set")
		}
		ids[set.ID] = true
		for _, name := range set.Colors {
			if strings.TrimSpace(name) == "" {
				return artworkError("invalid Tiled terrain name")
			}
		}
		if len(set.ColorProbabilities) != 0 && len(set.ColorProbabilities) != len(set.Colors) {
			return artworkError("invalid Tiled terrain probabilities")
		}
		for _, probability := range set.ColorProbabilities {
			if !validTiledProbability(probability) {
				return artworkError("invalid Tiled terrain probability")
			}
		}
		seen := make(map[string]bool, len(set.Variants))
		for _, variant := range set.Variants {
			stamp := stamps[variant.Tile]
			if stamp == nil || stamp.Width != set.Size || stamp.Height != set.Size || seen[variant.Tile] {
				return artworkError("invalid Tiled terrain variant")
			}
			seen[variant.Tile] = true
			for slot, color := range variant.Wang {
				if color < 0 || color > len(set.Colors) || (color > 0 && !tiledTerrainSlot(set.Type, slot)) {
					return artworkError("invalid Tiled terrain slot")
				}
			}
		}
	}
	return nil
}
