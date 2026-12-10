package project

import (
	"bytes"
	"fmt"
	"math"
	"os"
	"sync"
)

// ManifestCache coalesces read-only requests for the same saved manifest.
// The returned project is shared and must not be mutated.
type ManifestCache struct {
	mu     sync.Mutex
	file   os.FileInfo
	change [2]int64
	saved  Saved
}

// Read resolves the current path and reads metadata and content from the same
// open file. Only cache on filesystems that report a metadata change time.
func (cache *ManifestCache) Read(path string) (Saved, error) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	resolved, err := canonicalPath(path)
	if err != nil {
		return Saved{}, err
	}
	file, err := os.Open(resolved)
	if err != nil {
		return Saved{}, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return Saved{}, err
	}
	if !info.Mode().IsRegular() {
		return Saved{}, fmt.Errorf("load Cartquilt project: expected a regular manifest file")
	}
	change, cacheable := manifestChangeTime(file, info)
	if cacheable && cache.file != nil && cache.saved.Path == resolved &&
		info.Size() == cache.file.Size() && info.ModTime().Equal(cache.file.ModTime()) &&
		change == cache.change && os.SameFile(info, cache.file) {
		return cache.saved, nil
	}

	// Preallocate on cache misses so reading through the open descriptor doesn't
	// require successively larger buffers for dense manifests.
	var data bytes.Buffer
	if size := info.Size(); size >= 0 && size <= int64(math.MaxInt)-bytes.MinRead {
		data.Grow(int(size) + bytes.MinRead)
	}
	if _, err := data.ReadFrom(file); err != nil {
		return Saved{}, err
	}
	snapshot, err := decodeSnapshot(data.Bytes())
	if err != nil {
		return Saved{}, err
	}
	saved := Saved{Path: resolved, Snapshot: snapshot}
	if cacheable {
		cache.file, cache.change, cache.saved = info, change, saved
	} else {
		cache.file, cache.saved = nil, Saved{}
	}
	return saved, nil
}
