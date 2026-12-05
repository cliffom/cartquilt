package project

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type NamedOption struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}
type MovementSettings struct {
	NamedOption
	Speed        float64 `json:"speed"`
	Acceleration float64 `json:"acceleration"`
	Braking      float64 `json:"braking"`
	Directions   int     `json:"directions"`
	Normalize    bool    `json:"normalize"`
	AirControl   float64 `json:"airControl"`
	Gravity      float64 `json:"gravity"`
	LaunchSpeed  float64 `json:"launchSpeed"`
	MaxFallSpeed float64 `json:"maxFallSpeed"`
}
type CameraSettings struct {
	NamedOption
	Mode  string `json:"mode"`
	DeadX int    `json:"deadX"`
	DeadY int    `json:"deadY"`
	Clamp bool   `json:"clamp"`
}
type ScenePreset struct {
	NamedOption
	Width    int      `json:"width"`
	Height   int      `json:"height"`
	Movement string   `json:"movement,omitempty"`
	Layers   []string `json:"layers,omitempty"`
}
type SceneOptions struct {
	Movement string    `json:"movement,omitempty"`
	Camera   string    `json:"camera,omitempty"`
	Bounds   *TileArea `json:"bounds,omitempty"`
	Region   string    `json:"region,omitempty"`
	Floor    string    `json:"floor,omitempty"`
	Isolated bool      `json:"isolated,omitempty"`
	Facing   string    `json:"facing,omitempty"`
}
type SceneDimensions struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}
type WorldSettings struct {
	SceneSize   *SceneDimensions   `json:"sceneSize,omitempty"`
	Movements   []MovementSettings `json:"movements,omitempty"`
	Cameras     []CameraSettings   `json:"cameras,omitempty"`
	Presets     []ScenePreset      `json:"presets,omitempty"`
	Regions     []NamedOption      `json:"regions,omitempty"`
	Floors      []NamedOption      `json:"floors,omitempty"`
	Movement    string             `json:"movement,omitempty"`
	Camera      string             `json:"camera,omitempty"`
	Preset      string             `json:"preset,omitempty"`
	Start       *Destination       `json:"start,omitempty"`
	Footprint   *ActorFootprint    `json:"footprint,omitempty"`
	Facing      string             `json:"facing,omitempty"`
	Velocity    string             `json:"velocity,omitempty"`
	ReturnRoute bool               `json:"returnRoute,omitempty"`
}

// EffectiveGameplay is the authored or built-in configuration used at play start.
type EffectiveGameplay struct {
	Movement       MovementSettings `json:"movement"`
	MovementSource string           `json:"movementSource"`
	Camera         CameraSettings   `json:"camera"`
	CameraSource   string           `json:"cameraSource"`
	Footprint      ActorFootprint   `json:"footprint"`
}

func (p Project) gameplay(scene Scene) EffectiveGameplay {
	result := EffectiveGameplay{
		Movement:       MovementSettings{NamedOption: NamedOption{ID: "standard", Name: "Standard"}, Speed: 60, Directions: 4, Normalize: true, AirControl: 1, Gravity: 900, LaunchSpeed: 210, MaxFallSpeed: 240},
		Camera:         CameraSettings{NamedOption: NamedOption{ID: "follow", Name: "Follow player"}, Mode: "follow", Clamp: true},
		MovementSource: "World", CameraSource: "World", Footprint: ActorFootprint{Width: pixelsPerTile, Height: pixelsPerTile},
	}
	w := p.Settings
	if w == nil {
		return result
	}
	movement, camera := w.Movement, w.Camera
	if scene.Options != nil {
		if scene.Options.Movement != "" {
			movement = scene.Options.Movement
			result.MovementSource = "Scene"
		}
		if scene.Options.Camera != "" {
			camera = scene.Options.Camera
			result.CameraSource = "Scene"
		}
	}
	for _, m := range w.Movements {
		if m.ID == movement {
			result.Movement = m
			break
		}
	}
	for _, c := range w.Cameras {
		if c.ID == camera {
			result.Camera = c
			break
		}
	}
	if w.Footprint != nil {
		result.Footprint = *w.Footprint
	}
	return result
}

func between(value, min, max float64) bool { return value >= min && value <= max }

func validFacing(s string) bool {
	return slices.Contains([]string{"", "up", "down", "left", "right"}, s)
}
func validVelocity(s string) bool { return s == "" || s == "carry" || s == "reset" }
func validateWorld(p Project) error {
	w := p.Settings
	if w == nil {
		w = &WorldSettings{}
	}
	names := map[string]map[string]bool{}
	add := func(kind string, n NamedOption) error {
		if names[kind] == nil {
			names[kind] = map[string]bool{}
		}
		if !idPattern.MatchString(n.ID) || strings.TrimSpace(n.Name) == "" || names[kind][n.ID] {
			return fmt.Errorf("%w: invalid or duplicate %s %q", ErrInvalidInput, kind, n.ID)
		}
		names[kind][n.ID] = true
		return nil
	}
	ref := func(kind, id string) error {
		if id != "" && !names[kind][id] {
			return fmt.Errorf("%w: unknown %s %q", ErrInvalidInput, kind, id)
		}
		return nil
	}
	for _, m := range w.Movements {
		if err := add("movement", m.NamedOption); err != nil {
			return err
		}
		if !between(m.Speed, 0.001, 960) || !between(m.Acceleration, 0, 57600) || !between(m.Braking, 0, 57600) {
			return fmt.Errorf("%w: check speed, acceleration and braking for %q", ErrInvalidInput, m.Name)
		}
		if (m.Directions != 4 && m.Directions != 8) || !between(m.AirControl, 0, 1) {
			return fmt.Errorf("%w: choose four or eight directions and air control from 0 to 1 for %q", ErrInvalidInput, m.Name)
		}
		if !between(m.Gravity, 0.001, 57600) || !between(m.LaunchSpeed, 0.001, 1920) || !between(m.MaxFallSpeed, 0.001, 1920) || m.LaunchSpeed*60 < m.Gravity {
			return fmt.Errorf("%w: check gravity, launch speed and fall speed for %q (allow at least one tick to apex)", ErrInvalidInput, m.Name)
		}
	}
	for _, c := range w.Cameras {
		if err := add("camera", c.NamedOption); err != nil {
			return err
		}
		if c.Mode != "fixed" && c.Mode != "follow" || c.DeadX < 0 || c.DeadX > 160 || c.DeadY < 0 || c.DeadY > 144 {
			return fmt.Errorf("%w: invalid camera mode or dead zone for %q", ErrInvalidInput, c.Name)
		}
	}
	for _, s := range w.Presets {
		if err := add("preset", s.NamedOption); err != nil {
			return err
		}
		if err := ref("movement", s.Movement); err != nil {
			return err
		}
		if !validSceneDimensions(s.Width, s.Height) {
			return fmt.Errorf("%w: invalid preset dimensions", ErrInvalidInput)
		}
		for _, n := range s.Layers {
			if strings.TrimSpace(n) == "" {
				return fmt.Errorf("%w: name each preset layer", ErrInvalidInput)
			}
		}
	}
	for kind, values := range map[string][]NamedOption{"region": w.Regions, "floor": w.Floors} {
		for _, v := range values {
			if err := add(kind, v); err != nil {
				return err
			}
		}
	}
	for kind, id := range map[string]string{"movement": w.Movement, "camera": w.Camera, "preset": w.Preset} {
		if err := ref(kind, id); err != nil {
			return err
		}
	}
	if w.SceneSize != nil && !validSceneDimensions(w.SceneSize.Width, w.SceneSize.Height) {
		return fmt.Errorf("%w: choose World scene dimensions from 1 to %d tiles", ErrInvalidInput, maxSceneTiles)
	}
	if !w.Footprint.valid() || !validFacing(w.Facing) || !validVelocity(w.Velocity) {
		return fmt.Errorf("%w: check World footprint or transition defaults", ErrInvalidInput)
	}
	if w.Start != nil {
		i := sceneIndex(p, w.Start.SceneID)
		if i < 0 || w.Start.EntranceID != "" && !slices.ContainsFunc(p.Scenes[i].Entrances, func(e Entrance) bool { return e.ID == w.Start.EntranceID }) {
			return fmt.Errorf("%w: choose another World starting scene or entrance first", ErrInvalidInput)
		}
	}
	for _, s := range p.Scenes {
		o := s.Options
		if o == nil {
			continue
		}
		for kind, id := range map[string]string{"movement": o.Movement, "camera": o.Camera, "region": o.Region, "floor": o.Floor} {
			if err := ref(kind, id); err != nil {
				return fmt.Errorf("scene %q: %w", s.Name, err)
			}
		}
		if !validFacing(o.Facing) || o.Bounds != nil && !o.Bounds.inBounds(s) {
			return fmt.Errorf("%w: check facing and camera bounds in %q", ErrInvalidInput, s.Name)
		}
	}
	return nil
}

// Commit the World catalog and an optional room assignment together, including
// when a Scene author creates a shared profile from the effective profile.
type SettingsInput struct {
	BaseRevision string         `json:"baseRevision"`
	Settings     *WorldSettings `json:"settings,omitempty"`
	SceneID      string         `json:"sceneId,omitempty"`
	Options      *SceneOptions  `json:"options,omitempty"`
}

func SaveSettings(path string, input SettingsInput) (SceneResult, error) {
	if input.Settings == nil && input.Options == nil || (input.Options == nil) != (input.SceneID == "") {
		return SceneResult{}, fmt.Errorf("%w: supply World settings or scene options", ErrInvalidInput)
	}
	return writeManifest(path, input.BaseRevision, func(_ string, p Project, data []byte) ([]byte, string, error) {
		set := func(raw []byte, field string, value any) ([]byte, error) {
			start, end, _, err := manifestFieldSpan(raw, field)
			if err != nil {
				return nil, err
			}
			v, err := json.Marshal(value)
			if err != nil {
				return nil, err
			}
			return replaceManifestField(raw, field, start, end, v), nil
		}
		var err error
		if input.Settings != nil {
			data, err = set(data, "settings", input.Settings)
			if err != nil {
				return nil, "", err
			}
		}
		if input.Options != nil {
			i := sceneIndex(p, input.SceneID)
			if i < 0 {
				return nil, "", ErrSceneNotFound
			}
			var raw struct{ Scenes []json.RawMessage }
			if err = json.Unmarshal(data, &raw); err != nil {
				return nil, "", err
			}
			if err = preserveInheritedConnections(data, raw.Scenes); err != nil {
				return nil, "", err
			}
			raw.Scenes[i], err = set(raw.Scenes[i], "options", input.Options)
			if err != nil {
				return nil, "", err
			}
			data, err = set(data, "scenes", raw.Scenes)
		}
		return data, input.SceneID, err
	})
}
