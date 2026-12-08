package project

import (
	"encoding/json"
	"slices"
)

type SceneLayersInput struct {
	BaseRevision string      `json:"baseRevision"`
	Blockout     *Blockout   `json:"blockout"`
	TileLayers   []TileLayer `json:"tileLayers"`
}

// RestoreSceneLayers saves the two working layers in one revision, including
// restores from an undo or redo of an artwork and terrain move.
func RestoreSceneLayers(path, sceneID string, input SceneLayersInput) (SceneResult, error) {
	if !idPattern.MatchString(sceneID) || input.BaseRevision == "" || input.Blockout == nil || input.TileLayers == nil {
		return SceneResult{}, artworkError("provide a scene, revision, blockout, and artwork layers")
	}
	return writeScenes(path, input.BaseRevision, func(current Project, entries []json.RawMessage) ([]json.RawMessage, string, error) {
		index := slices.IndexFunc(current.Scenes, func(scene Scene) bool { return scene.ID == sceneID })
		if index < 0 {
			return nil, "", ErrSceneNotFound
		}
		scene := current.Scenes[index]
		scene.Blockout, scene.TileLayers = input.Blockout, input.TileLayers
		if err := validateBlockout(scene, *scene.Blockout); err != nil {
			return nil, "", err
		}
		if err := validateTileLayers(scene); err != nil {
			return nil, "", err
		}
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(entries[index], &fields); err != nil {
			return nil, "", err
		}
		for key, value := range map[string]any{
			"blockout": scene.Blockout, "tileLayers": scene.TileLayers,
			"sceneLayersWriteID": newObjectID("scene-layers-write"),
		} {
			data, err := json.Marshal(value)
			if err != nil {
				return nil, "", err
			}
			fields[key] = data
		}
		entry, err := json.Marshal(fields)
		entries[index] = entry
		return entries, sceneID, err
	})
}
