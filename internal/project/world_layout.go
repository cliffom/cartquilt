package project

import (
	"encoding/json"
	"fmt"
	"math"
	"slices"
)

const (
	worldCardWidth = 208
	worldCardGap   = 24
)

// Match the full-size World map card, including its two lines of labels.
func worldCardHeight(scene Scene) int {
	image := ((worldCardWidth-14)*scene.Height + scene.Width/2) / scene.Width
	return 40 + min(144, max(64, image))
}

func placedNeighbor(scene Scene, placed []Scene) string {
	for _, other := range placed {
		if scenesLinked(scene, other) {
			return other.ID
		}
	}
	return ""
}

func scenesLinked(a, b Scene) bool {
	return slices.ContainsFunc(a.Exits, func(exit Exit) bool { return exit.Destination.SceneID == b.ID }) ||
		slices.ContainsFunc(b.Exits, func(exit Exit) bool { return exit.Destination.SceneID == a.ID })
}

func validDirection(direction string) bool {
	return direction == "" || direction == "right" || direction == "left" || direction == "up" || direction == "down"
}

func shiftWorld(value, delta int) int {
	return int(max(int64(minWorldCoordinate), min(int64(maxWorldCoordinate), int64(value)+int64(delta))))
}

func placeScene(placed []Scene, scene Scene, near, direction string) (Point, error) {
	if !validDirection(direction) || (direction != "" && near == "") {
		return Point{}, blockoutError("use left, right, up or down with a nearby scene ID")
	}
	preferred := Point{}
	height := worldCardHeight(scene)
	if near != "" {
		i := slices.IndexFunc(placed, func(s Scene) bool { return s.ID == near })
		if i == -1 {
			return Point{}, blockoutError("nearby scene %q has no position", near)
		}
		anchor := placed[i]
		preferred = anchor.World
		switch direction {
		case "left":
			preferred.X = shiftWorld(preferred.X, -worldCardWidth-worldCardGap)
		case "up":
			preferred.Y = shiftWorld(preferred.Y, -height-worldCardGap)
		case "down":
			preferred.Y = shiftWorld(preferred.Y, worldCardHeight(anchor)+worldCardGap)
		default:
			preferred.X = shiftWorld(preferred.X, worldCardWidth+worldCardGap)
		}
	}
	type edge struct{ a, b Point }
	center := func(p Point, h int) Point { return Point{shiftWorld(p.X, worldCardWidth/2), shiftWorld(p.Y, h/2)} }
	anchors := map[string]Point{}
	for _, other := range placed {
		anchors[other.ID] = center(other.World, worldCardHeight(other))
	}
	var links []edge
	var neighbors []Point
	for _, other := range placed {
		for _, exit := range other.Exits {
			if end, ok := anchors[exit.Destination.SceneID]; ok {
				links = append(links, edge{anchors[other.ID], end})
			}
		}
		if scenesLinked(scene, other) {
			neighbors = append(neighbors, anchors[other.ID])
		}
	}
	bestScore := math.Inf(1)
	best := Point{}
	consider := func(p Point) {
		if !validWorldPosition(&p) {
			return
		}
		for _, other := range placed {
			dx := int64(p.X) - int64(other.World.X)
			dy := int64(p.Y) - int64(other.World.Y)
			if dx < worldCardWidth+worldCardGap && dx > -worldCardWidth-worldCardGap &&
				dy < int64(worldCardHeight(other)+worldCardGap) && dy > -int64(height+worldCardGap) {
				return
			}
		}
		score := math.Hypot(float64(p.X)-float64(preferred.X), float64(p.Y)-float64(preferred.Y))
		for _, neighbor := range neighbors {
			from := center(p, height)
			score += math.Hypot(float64(from.X)-float64(neighbor.X), float64(from.Y)-float64(neighbor.Y)) / float64(len(neighbors))
			for _, edge := range links {
				if crosses(from, neighbor, edge.a, edge.b) {
					score += worldCardWidth
				}
			}
		}
		if score < bestScore {
			bestScore, best = score, p
		}
	}
	consider(preferred)
	for _, other := range placed {
		x, y := other.World.X, other.World.Y
		for _, side := range []int{shiftWorld(x, worldCardWidth+worldCardGap), shiftWorld(x, -worldCardWidth-worldCardGap)} {
			consider(Point{side, y})
			consider(Point{side, preferred.Y})
		}
		for _, side := range []int{shiftWorld(y, worldCardHeight(other)+worldCardGap), shiftWorld(y, -height-worldCardGap)} {
			consider(Point{x, side})
			consider(Point{preferred.X, side})
		}
	}
	if math.IsInf(bestScore, 1) {
		return Point{}, fmt.Errorf("%w: no free World map position near the existing cards", ErrInvalidInput)
	}
	return best, nil
}

func crosses(a, b, c, d Point) bool {
	orientation := func(p, q, r Point) float64 {
		return (float64(q.X)-float64(p.X))*(float64(r.Y)-float64(p.Y)) - (float64(q.Y)-float64(p.Y))*(float64(r.X)-float64(p.X))
	}
	return orientation(a, b, c)*orientation(a, b, d) < 0 && orientation(c, d, a)*orientation(c, d, b) < 0
}

type WorldLayoutInput struct {
	BaseRevision string   `json:"baseRevision"`
	SceneIDs     []string `json:"sceneIds,omitempty" jsonschema:"Scene IDs to move. Omit to arrange the entire map. Unselected cards stay fixed."`
}

func ArrangeWorld(path string, input WorldLayoutInput) (SceneResult, error) {
	if input.BaseRevision == "" {
		return SceneResult{}, blockoutError("the current project revision is required")
	}
	return writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		selected := make(map[string]bool, len(input.SceneIDs))
		for _, id := range input.SceneIDs {
			if sceneIndex(current, id) < 0 {
				return nil, "", fmt.Errorf("%w: %s", ErrSceneNotFound, id)
			}
			selected[id] = true
		}
		var placed []Scene
		var pending []int
		for i, scene := range current.Scenes {
			if len(selected) == 0 || selected[scene.ID] {
				pending = append(pending, i)
			} else {
				placed = append(placed, scene)
			}
		}
		for len(pending) > 0 {
			index := 0
			for i, candidate := range pending {
				if placedNeighbor(current.Scenes[candidate], placed) != "" {
					index = i
					break
				}
			}
			i := pending[index]
			pending = slices.Delete(pending, index, index+1)
			scene := current.Scenes[i]
			position, err := placeScene(placed, scene, placedNeighbor(scene, placed), "")
			if err != nil {
				return nil, "", err
			}
			scene.World = position
			placed = append(placed, scene)
			var fields map[string]json.RawMessage
			if err := json.Unmarshal(entries[i], &fields); err != nil {
				return nil, "", err
			}
			fields["world"], _ = json.Marshal(position)
			entries[i], err = json.Marshal(fields)
			if err != nil {
				return nil, "", err
			}
		}
		return entries, "", nil
	})
}
