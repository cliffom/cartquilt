package project

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"strings"
)

//go:embed gbdk/main.c
var gbdkRuntime []byte

const gbdkMapLimit = 32

func ExportGBDKScene(path, id string) ([]byte, error) {
	saved, err := Load(path)
	if err != nil {
		return nil, err
	}
	for _, scene := range saved.Project.Scenes {
		if scene.ID == id {
			return exportGBDKScene(saved.Revision, scene)
		}
	}
	return nil, ErrSceneNotFound
}

func exportGBDKScene(revision string, scene Scene) ([]byte, error) {
	if scene.Width > gbdkMapLimit || scene.Height > gbdkMapLimit {
		return nil, fmt.Errorf("%w: this GBDK runtime uses one 32 × 32 tile background map", ErrInvalidInput)
	}
	if scene.Blockout == nil || scene.Blockout.Profile != "top-down" {
		return nil, fmt.Errorf("%w: export a saved top-down blockout with a player spawn", ErrInvalidInput)
	}
	tilemap, collision := gbdkBlockout(scene)
	var spawn *BlockoutElement
	for _, element := range scene.Blockout.Elements {
		if element.Kind == "player-spawn" {
			spawn = &element
			break
		}
	}
	if spawn == nil {
		return nil, fmt.Errorf("%w: add and save a Player spawn in Blockout", ErrInvalidInput)
	}
	if collision[spawn.Y*scene.Width+spawn.X] != 0 {
		return nil, fmt.Errorf("%w: the saved player spawn is on a blocked tile", ErrInvalidInput)
	}

	var header strings.Builder
	fmt.Fprintf(&header, "#define MAP_WIDTH %d\n#define MAP_HEIGHT %d\n#define SPAWN_X %d\n#define SPAWN_Y %d\n",
		scene.Width, scene.Height, spawn.X*pixelsPerTile, spawn.Y*pixelsPerTile)
	writeGBDKGrid(&header, "tilemap", tilemap, scene.Width)
	writeGBDKGrid(&header, "collision", collision, scene.Width)
	readme := fmt.Sprintf(`# %s

Cartquilt scene ID: %s
Saved project revision: %s

Build with GBDK-2020:

    lcc -Wm-yC -o scene.gbc main.c

Open scene.gbc in a Game Boy Color emulator and use the D-pad. The camera
follows the player and clamps at the scene edges.

This standalone runtime uses placeholder blockout tiles, an 8 × 8 player,
and the saved top-down collision grid (terrain, footprints, and overrides).
It exports a single scene from its authored spawn. Artwork, visible actors,
connections, entry selection, timing and replay are browser features outside
this target. The runtime uses one 32 × 32 background map and one hardware
sprite for the player. Scene inspector estimates describe authored actors.
`, scene.Name, scene.ID, revision)
	var output bytes.Buffer
	archive := zip.NewWriter(&output)
	for _, file := range []struct {
		name string
		data []byte
	}{
		{"main.c", gbdkRuntime},
		{"scene.h", []byte(header.String())},
		{"README.md", []byte(readme)},
	} {
		entry, err := archive.Create(file.name)
		if err != nil {
			return nil, err
		}
		if _, err := entry.Write(file.data); err != nil {
			return nil, err
		}
	}
	if err := archive.Close(); err != nil {
		return nil, err
	}
	return output.Bytes(), nil
}

func gbdkBlockout(scene Scene) (tilemap, collision []byte) {
	tilemap = make([]byte, scene.Width*scene.Height)
	collision = make([]byte, len(tilemap))
	fill := func(grid []byte, area TileArea, value byte) {
		for y := area.Y; y < area.Y+area.Height; y++ {
			for x := area.X; x < area.X+area.Width; x++ {
				grid[y*scene.Width+x] = value
			}
		}
	}
	for _, region := range scene.Blockout.Terrain {
		switch region.Kind {
		case "blocked":
			fill(tilemap, region.TileArea, 1)
			fill(collision, region.TileArea, 1)
		case "walkable":
			fill(tilemap, region.TileArea, 2)
		case "water", "pit", "hazard":
			fill(tilemap, region.TileArea, 3)
		}
	}
	for _, actor := range scene.Actors {
		if actor.Footprint == nil {
			continue
		}
		fp := actor.Footprint
		x, y := actor.X+fp.X, actor.Y+fp.Y
		left, top := max(0, x)/pixelsPerTile, max(0, y)/pixelsPerTile
		right := min(scene.Width, max(0, x+fp.Width+pixelsPerTile-1)/pixelsPerTile)
		bottom := min(scene.Height, max(0, y+fp.Height+pixelsPerTile-1)/pixelsPerTile)
		fill(collision, TileArea{Point: Point{X: left, Y: top}, Width: right - left, Height: bottom - top}, 1)
	}
	for _, region := range scene.Blockout.CollisionOverrides {
		if region.Kind == "open" {
			fill(collision, region.TileArea, 0)
		} else {
			fill(collision, region.TileArea, 1)
		}
	}
	// Draw effective walls and openings so the player can read the collision grid.
	for index, blocked := range collision {
		if blocked != 0 {
			tilemap[index] = 1
		} else if tilemap[index] == 1 {
			tilemap[index] = 2
		}
	}
	return tilemap, collision
}

func writeGBDKGrid(out *strings.Builder, name string, grid []byte, width int) {
	fmt.Fprintf(out, "\nstatic const uint8_t %s[] = {\n", name)
	for index, value := range grid {
		if index%width == 0 {
			out.WriteString("    ")
		}
		fmt.Fprintf(out, "%d,", value)
		if index%width == width-1 {
			out.WriteByte('\n')
		} else {
			out.WriteByte(' ')
		}
	}
	out.WriteString("};\n")
}
