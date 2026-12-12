package project

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"
)

type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}
type ActorFootprint struct {
	Point
	Width  int `json:"width"`
	Height int `json:"height"`
}

func (f *ActorFootprint) valid() bool {
	const limit = maxSceneTiles * pixelsPerTile
	return f == nil || (f.X >= -limit && f.X <= limit && f.Y >= -limit && f.Y <= limit &&
		f.Width > 0 && f.Width <= limit && f.Height > 0 && f.Height <= limit)
}

type Actor struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Sprite    string          `json:"sprite"`
	Width     int             `json:"width"`
	Height    int             `json:"height"`
	Footprint *ActorFootprint `json:"footprint,omitempty"`
	Point
}
type Scene struct {
	Options    *SceneOptions `json:"options,omitempty"`
	ID         string        `json:"id"`
	Name       string        `json:"name"`
	Art        string        `json:"art"`
	Color      string        `json:"color,omitempty"`
	Width      int           `json:"width"`
	Height     int           `json:"height"`
	World      Point         `json:"world"`
	Actors     []Actor       `json:"actors"`
	Entrances  []Entrance    `json:"entrances,omitempty"`
	Exits      []Exit        `json:"exits,omitempty"`
	Blockout   *Blockout     `json:"blockout,omitempty"`
	TileLayers []TileLayer   `json:"tileLayers,omitempty"`
}
type Project struct {
	Settings       *WorldSettings  `json:"settings,omitempty"`
	Version        int             `json:"version"`
	ID             string          `json:"id"`
	Name           string          `json:"name"`
	Scenes         []Scene         `json:"scenes"`
	ArtworkImports []ArtworkImport `json:"artworkImports,omitempty"`
	PlaytestRoutes []PlaytestRoute `json:"playtestRoutes,omitempty"`
}
type Snapshot struct {
	ActorReceipts []ActorReceipt `json:"actorReceipts,omitempty"`
	Revision      string         `json:"revision"`
	Project       Project        `json:"project"`
}

var idPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)
var sceneColorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
var assetPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]+\.png$`)

func Load(path string) (Snapshot, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Snapshot{}, err
	}
	return decodeSnapshot(data)
}

func validProjectHeader(version int, id, name string, hasScenes bool) bool {
	return version == projectVersion && idPattern.MatchString(id) && name != "" && hasScenes
}

// A coordinate outside the native int range fails during unmarshalling, before
// scene validation. Recover the owning ID for that diagnostic on the error path.
func snapshotDecodeError(data []byte, err error) error {
	var field *json.UnmarshalTypeError
	if !errors.As(err, &field) {
		return err
	}
	path := strings.ToLower(field.Field)
	if !strings.HasPrefix(path, "scenes.") || (!strings.HasSuffix(path, ".world.x") && !strings.HasSuffix(path, ".world.y")) {
		return err
	}
	if id := sceneIDAtOffset(data, field.Offset); id != "" {
		return fmt.Errorf("scene %q: invalid World position: %w", id, err)
	}
	return err
}

// The error is inside a scene's World position. Locate the enclosing scene
// object in the original bytes, before duplicate JSON members are collapsed.
func sceneIDAtOffset(data []byte, offset int64) string {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	depth := 0
	var sceneStart int64
	for decoder.InputOffset() < offset {
		token, err := decoder.Token()
		if err != nil {
			return ""
		}
		switch token {
		case json.Delim('{'), json.Delim('['):
			// A scene object is directly inside the manifest's scenes array.
			if depth == 2 && token == json.Delim('{') {
				sceneStart = decoder.InputOffset() - 1
			}
			depth++
		case json.Delim('}'), json.Delim(']'):
			depth--
		}
	}
	var scene struct{ ID string }
	if sceneStart == 0 || json.NewDecoder(bytes.NewReader(data[sceneStart:])).Decode(&scene) != nil {
		return ""
	}
	return scene.ID
}

func decodeSnapshot(data []byte) (Snapshot, error) {
	var p Project
	if err := json.Unmarshal(data, &p); err != nil {
		return Snapshot{}, snapshotDecodeError(data, err)
	}
	if !validProjectHeader(p.Version, p.ID, p.Name, p.Scenes != nil) {
		return Snapshot{}, fmt.Errorf("invalid project header")
	}
	if err := validateArtworkImports(p.ArtworkImports); err != nil {
		return Snapshot{}, err
	}
	importedIDs := map[string]bool{}
	for _, pack := range p.ArtworkImports {
		for _, asset := range pack.Assets {
			importedIDs[asset.ID] = true
		}
	}
	ids := map[string]bool{}
	for _, s := range p.Scenes {
		if ids[s.ID] || !idPattern.MatchString(s.ID) || s.Name == "" ||
			(s.Art != "" && !assetPattern.MatchString(s.Art)) || (s.Color != "" && !sceneColorPattern.MatchString(s.Color)) ||
			!validSceneDimensions(s.Width, s.Height) || s.Actors == nil {
			return Snapshot{}, fmt.Errorf("invalid scene %q", s.ID)
		}
		if !validWorldPosition(&s.World) {
			return Snapshot{}, fmt.Errorf("scene %q: World position must have coordinates from %d to %d", s.ID, minWorldCoordinate, maxWorldCoordinate)
		}
		if s.Blockout != nil {
			if err := validateBlockout(s, *s.Blockout); err != nil {
				return Snapshot{}, fmt.Errorf("scene %q: %w", s.Name, err)
			}
		}
		if err := validateTileLayers(s); err != nil {
			return Snapshot{}, fmt.Errorf("scene %q: %w", s.Name, err)
		}
		for _, layer := range s.TileLayers {
			for _, region := range layer.Tiles {
				if managedArtworkID("tile", region.Tile) && !importedIDs[region.Tile] {
					return Snapshot{}, fmt.Errorf("unknown imported tile %q in scene %q", region.Tile, s.Name)
				}
			}
		}
		ids[s.ID] = true
		actors := map[string]bool{}
		for _, a := range s.Actors {
			if actors[a.ID] || !idPattern.MatchString(a.ID) || a.Name == "" ||
				(!artworkReference("sprite", a.Sprite) && !assetPattern.MatchString(a.Sprite)) ||
				(managedArtworkID("sprite", a.Sprite) && !importedIDs[a.Sprite]) ||
				a.Width < 1 || a.Height < 1 || a.X < 0 || a.Y < 0 || !a.Footprint.valid() ||
				a.Width > s.Width*pixelsPerTile-a.X || a.Height > s.Height*pixelsPerTile-a.Y {
				return Snapshot{}, fmt.Errorf("invalid actor %q in %s", a.ID, s.ID)
			}
			actors[a.ID] = true
		}
	}
	if len(p.PlaytestRoutes) > 0 {
		ids := make(map[string]bool, len(p.PlaytestRoutes))
		for _, route := range p.PlaytestRoutes {
			if err := validatePlaytestRoute(route); err != nil {
				return Snapshot{}, err
			}
			if ids[route.ID] {
				return Snapshot{}, fmt.Errorf("duplicate playtest route ID %q", route.ID)
			}
			ids[route.ID] = true
		}
	}
	if err := validateWorld(p); err != nil {
		return Snapshot{}, err
	}
	if err := validateConnections(p); err != nil {
		return Snapshot{}, err
	}
	return Snapshot{Revision: fmt.Sprintf("%x", sha256.Sum256(data)), Project: p}, nil
}
