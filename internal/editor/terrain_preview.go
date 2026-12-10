package editor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"sync"

	"cartquilt/internal/project"
)

type terrainPreviewInput struct {
	BaseRevision string                `json:"baseRevision"`
	LayerID      string                `json:"layerId"`
	Draft        json.RawMessage       `json:"draft,omitempty"`
	Stroke       project.TerrainStroke `json:"stroke"`
}

type terrainPreviewKey struct {
	revision, scene, layer, draft string
}

// Keep only the most recently prepared layer per open project. Requests can
// finish independently because the prepared input is immutable.
type terrainPreviewCache struct {
	mu    sync.Mutex
	key   terrainPreviewKey
	value *project.PreparedTerrainPreview
}

func (cache *terrainPreviewCache) prepare(saved project.Saved, sceneID string, input terrainPreviewInput) (*project.PreparedTerrainPreview, error) {
	if input.BaseRevision == "" || input.BaseRevision != saved.Revision {
		return nil, project.ErrStaleRevision
	}
	key := terrainPreviewKey{saved.Revision, sceneID, input.LayerID, string(input.Draft)}
	cache.mu.Lock()
	cached := cache.value
	matches := cache.key == key
	cache.mu.Unlock()
	if matches && cached != nil {
		return cached, nil
	}
	var draft *project.TerrainLayerDraft
	if len(input.Draft) != 0 {
		decoder := json.NewDecoder(bytes.NewReader(input.Draft))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&draft); err != nil || draft == nil {
			return nil, project.ErrInvalidInput
		}
	}
	prepared, err := project.PrepareTerrainPreview(saved, sceneID, input.LayerID, draft)
	if err != nil {
		return nil, err
	}
	cache.mu.Lock()
	cache.key, cache.value = key, prepared
	cache.mu.Unlock()
	return prepared, nil
}

func terrainPreviewRoute(path string, readSnapshot func() (project.Snapshot, error)) http.HandlerFunc {
	var cache terrainPreviewCache
	return func(w http.ResponseWriter, r *http.Request) {
		var input terrainPreviewInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxArtworkRestoreSize) || r.Context().Err() != nil {
			return
		}
		snapshot, err := readSnapshot()
		var preview project.TerrainPatchPreview
		if err == nil {
			saved := project.Saved{Path: path, Snapshot: snapshot}
			if prepared, prepareErr := cache.prepare(saved, r.PathValue("scene"), input); prepareErr == nil {
				preview, err = prepared.Stroke(r.Context(), input.Stroke)
			} else {
				err = prepareErr
			}
		}
		if r.Context().Err() != nil {
			return
		}
		if err != nil {
			writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(preview)
	}
}
