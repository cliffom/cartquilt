package project

import "slices"

// The caller supplies its own common ancestor and draft. BaseRevision names
// the saved side of this comparison, never the revision that began the draft.
type BlockoutResolutionInput struct {
	ProjectID    string           `json:"projectId"`
	BaseRevision string           `json:"baseRevision"`
	Width        int              `json:"width"`
	Height       int              `json:"height"`
	LayerIDs     []string         `json:"layerIds,omitempty"`
	Entrances    []Entrance       `json:"entrances,omitempty"`
	Exits        []Exit           `json:"exits,omitempty"`
	Baseline     *Blockout        `json:"baseline"`
	Draft        *Blockout        `json:"draft"`
	Choices      []BlockoutChoice `json:"choices,omitempty"`
}

type BlockoutChoice struct {
	X    *int   `json:"x"`
	Y    *int   `json:"y"`
	Side string `json:"side" jsonschema:"saved or draft"`
}

type DisputedCell struct {
	Point
	Baseline string `json:"baseline"`
	Saved    string `json:"saved"`
	Draft    string `json:"draft"`
}

type BlockoutComparison struct {
	Revision  string         `json:"revision"`
	SceneID   string         `json:"sceneId"`
	SavedOnly int            `json:"savedOnly"`
	DraftOnly int            `json:"draftOnly"`
	Identical int            `json:"identical"`
	Conflicts []DisputedCell `json:"conflicts"`
}

func CompareBlockout(saved Snapshot, sceneID string, input BlockoutResolutionInput) (BlockoutComparison, error) {
	if len(input.Choices) > 0 {
		return BlockoutComparison{}, blockoutError("supply choices only when committing a resolution")
	}
	review, _, err := compareBlockout(saved, sceneID, input, false)
	return review, err
}

func ResolveBlockout(path, sceneID string, input BlockoutResolutionInput) (SceneResult, error) {
	saved, err := Load(path)
	if err != nil {
		return SceneResult{}, err
	}
	_, merged, err := compareBlockout(saved, sceneID, input, true)
	if err != nil {
		return SceneResult{}, err
	}
	// Restore validates again and checks the reviewed revision under the manifest lock.
	return RestoreBlockout(path, sceneID, RestoreBlockoutInput{BaseRevision: input.BaseRevision, Blockout: &merged, AdvanceRevision: true})
}

func compareBlockout(snapshot Snapshot, sceneID string, in BlockoutResolutionInput, commit bool) (BlockoutComparison, Blockout, error) {
	var review BlockoutComparison
	var merged Blockout
	if snapshot.Revision != in.BaseRevision {
		return review, merged, ErrStaleRevision
	}
	i := slices.IndexFunc(snapshot.Project.Scenes, func(s Scene) bool { return s.ID == sceneID })
	if i < 0 {
		return review, merged, ErrSceneNotFound
	}
	scene := snapshot.Project.Scenes[i]
	if in.ProjectID != snapshot.Project.ID || in.Width != scene.Width || in.Height != scene.Height || in.Baseline == nil || in.Draft == nil {
		return review, merged, blockoutError("provide the matching project, scene size, common baseline and draft")
	}
	if !slices.EqualFunc(scene.TileLayers, in.LayerIDs, func(layer TileLayer, id string) bool { return layer.ID == id }) || !slices.Equal(scene.Entrances, in.Entrances) || !slices.Equal(scene.Exits, in.Exits) {
		return review, merged, blockoutError("the layer order or room connections changed")
	}
	merged = Blockout{Profile: DefaultMovementProfile}
	if scene.Blockout != nil {
		merged = *scene.Blockout
	}
	for _, layer := range []*Blockout{in.Baseline, in.Draft} {
		if err := validateBlockout(scene, *layer); err != nil {
			return review, merged, err
		}
		if layer.Profile != merged.Profile || !slices.Equal(layer.Elements, merged.Elements) || !slices.Equal(layer.CollisionOverrides, merged.CollisionOverrides) {
			return review, merged, blockoutError("cell resolution requires unchanged scene type, markers, guides and overrides")
		}
	}
	const limit = 128
	if len(in.Choices) > limit {
		return review, merged, blockoutError("resolve up to %d disputed cells at once", limit)
	}
	choices := make(map[Point]string, len(in.Choices))
	for _, choice := range in.Choices {
		if choice.X == nil || choice.Y == nil {
			return review, merged, blockoutError("supply both coordinates for each disputed cell")
		}
		point := Point{*choice.X, *choice.Y}
		if choices[point] != "" || (choice.Side != "saved" && choice.Side != "draft") {
			return review, merged, blockoutError("choose saved or draft exactly once per disputed cell")
		}
		choices[point] = choice.Side
	}
	review = BlockoutComparison{Revision: snapshot.Revision, SceneID: sceneID, Conflicts: []DisputedCell{}}
	// Intern validated kinds to keep the three maximum-size grids near 3 MiB.
	kinds := []string{""}
	grid := func(regions []BlockoutRegion) []byte {
		cells := make([]byte, scene.Width*scene.Height)
		for _, r := range regions {
			k := slices.Index(kinds, r.Kind)
			if k < 0 {
				k = len(kinds)
				kinds = append(kinds, r.Kind)
			}
			for y := r.Y; y < r.Y+r.Height; y++ {
				for x := r.X; x < r.X+r.Width; x++ {
					cells[y*scene.Width+x] = byte(k)
				}
			}
		}
		return cells
	}
	base, saved, draft := grid(in.Baseline.Terrain), grid(merged.Terrain), grid(in.Draft.Terrain)
	for _, entry := range scene.Entrances {
		if touchesChange(entry.area(), scene.Width, base, saved, draft) {
			return review, merged, blockoutError("terrain touches a room entrance")
		}
	}
	for _, exit := range scene.Exits {
		if touchesChange(exit.area(), scene.Width, base, saved, draft) {
			return review, merged, blockoutError("terrain touches a room exit")
		}
	}
	for _, layer := range scene.TileLayers {
		for _, stamp := range layer.TerrainPlacements {
			if touchesChange(stamp.area(), scene.Width, base, saved, draft) {
				return review, merged, blockoutError("terrain touches an artwork stamp")
			}
		}
	}
	changed := false
	for i, b := range base {
		s, d := saved[i], draft[i]
		if b == s && s == d {
			continue
		}
		if b != 0 && (s == 0 || d == 0) {
			return review, merged, blockoutError("moves and erasures need manual review")
		}
		switch {
		case s == d:
			review.Identical++
		case d == b:
			review.SavedOnly++
		case s == b:
			review.DraftOnly++
			saved[i] = d
			changed = true
		default:
			if len(review.Conflicts) >= limit {
				return review, merged, blockoutError("resolve up to %d disputed cells at once", limit)
			}
			p := Point{i % scene.Width, i / scene.Width}
			review.Conflicts = append(review.Conflicts, DisputedCell{p, kinds[b], kinds[s], kinds[d]})
			if commit {
				switch choices[p] {
				case "draft":
					saved[i] = d
					changed = true
				case "saved":
				default:
					return review, merged, blockoutError("choose saved or draft at %d, %d", p.X, p.Y)
				}
				delete(choices, p)
			}
		}
	}
	if len(choices) != 0 {
		return review, merged, blockoutError("only disputed cells may have choices")
	}
	if commit && changed {
		regions, err := resolutionRegions(scene, saved, kinds)
		if err != nil {
			return review, merged, err
		}
		merged.Terrain = regions
	}
	return review, merged, nil
}

func touchesChange(area TileArea, width int, base, saved, draft []byte) bool {
	for y := area.Y; y < area.Y+area.Height; y++ {
		for x := area.X; x < area.X+area.Width; x++ {
			i := y*width + x
			if base[i] != saved[i] || base[i] != draft[i] {
				return true
			}
		}
	}
	return false
}

func resolutionRegions(scene Scene, saved []byte, kinds []string) ([]BlockoutRegion, error) {
	// Extend matching horizontal runs downward. Stop at the format limit,
	// even if a large valid pair would produce a fragmented combination.
	var regions []BlockoutRegion
	previous := make([]int, scene.Width)
	for y := 0; y < scene.Height; y++ {
		row := saved[y*scene.Width : (y+1)*scene.Width]
		for x := 0; x < scene.Width; {
			start, k := x, row[x]
			for x < scene.Width && row[x] == k {
				x++
			}
			if k == 0 {
				continue
			}
			if len(regions) > 0 {
				r := &regions[previous[start]]
				if r.X == start && r.Width == x-start && r.Kind == kinds[k] && r.Y+r.Height == y {
					r.Height++
					continue
				}
			}
			if len(regions) >= maxBlockoutEntries {
				return nil, blockoutError("the combined terrain exceeds the region limit")
			}
			previous[start] = len(regions)
			regions = append(regions, BlockoutRegion{kinds[k], TileArea{Point{start, y}, x - start, 1}})
		}
	}
	return regions, nil
}
