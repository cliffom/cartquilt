package project

import (
	"fmt"
	"os"
	"sync"
)

type manifestState struct {
	info   os.FileInfo
	change [2]int64
}

func (state manifestState) matches(other manifestState) bool {
	return state.info != nil && other.info != nil && state.change != [2]int64{} &&
		state.change == other.change && state.info.Size() == other.info.Size() &&
		state.info.ModTime().Equal(other.info.ModTime()) && os.SameFile(state.info, other.info)
}

// ManifestCache coalesces read-only requests for the same saved manifest.
// The returned project is shared and must not be mutated.
type ManifestCache struct {
	mu    sync.Mutex
	state manifestState
	saved Saved
}

func (cache *ManifestCache) Read(path string) (Saved, error) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	resolved, err := canonicalPath(path)
	if err != nil {
		return Saved{}, err
	}
	state, err := statManifest(resolved)
	if err != nil {
		return Saved{}, err
	}
	if !state.info.Mode().IsRegular() {
		return Saved{}, fmt.Errorf("load Cartquilt project: expected a regular manifest file")
	}
	if cache.saved.Path == resolved && state.matches(cache.state) {
		return cache.saved, nil
	}

	// Load closes the file before decoding. On Windows, an open data handle
	// can prevent a concurrent save from atomically replacing the manifest.
	snapshot, err := Load(resolved)
	if err != nil {
		return Saved{}, err
	}
	saved := Saved{Path: resolved, Snapshot: snapshot}
	// A writer may have replaced or edited the file during Load. Only retain
	// the result if the file state was stable across the load.
	if state.change != [2]int64{} {
		if after, err := statManifest(resolved); err == nil && state.matches(after) {
			cache.state, cache.saved = after, saved
			return saved, nil
		}
	}
	cache.state, cache.saved = manifestState{}, Saved{}
	return saved, nil
}
