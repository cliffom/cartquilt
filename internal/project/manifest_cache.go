package project

import (
	"fmt"
	"sync"
	"time"
)

type manifestState struct {
	regular      bool
	size         int64
	modified     time.Time
	change       [2]int64
	identity     [2]uint64
	observedTick time.Duration
}

func (state manifestState) matches(other manifestState) bool {
	return state.change != [2]int64{} && state.identity != [2]uint64{} &&
		state.regular && other.regular && state.size == other.size &&
		state.modified.Equal(other.modified) && state.change == other.change &&
		state.identity == other.identity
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
	if !state.regular {
		return Saved{}, fmt.Errorf("load Cartquilt project: expected a regular manifest file")
	}
	if cache.saved.Path == resolved && state.matches(cache.state) {
		// A Windows in-place edit can restore mtime without advancing the
		// filesystem change time within one clock tick. Verify the digest
		// through the first hit in a later tick, then trust metadata again.
		if cache.state.observedTick == 0 {
			return cache.saved, nil
		}
		revision, err := manifestDigest(openManifestForDigest(resolved))
		if err != nil {
			return Saved{}, err
		}
		if revision == cache.saved.Revision {
			if state.observedTick != cache.state.observedTick {
				cache.state.observedTick = 0
			}
			return cache.saved, nil
		}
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
