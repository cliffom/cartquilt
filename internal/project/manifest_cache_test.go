package project

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestManifestCacheSharesOneSnapshotAcrossConcurrentReads(t *testing.T) {
	saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	state, err := statManifest(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if state.change == [2]int64{} {
		t.Skip("filesystem does not report a metadata change time")
	}

	var cache ManifestCache
	const readers = 32
	start := make(chan struct{})
	results := make(chan *Scene, readers)
	for range readers {
		go func() {
			<-start
			result, err := cache.Read(saved.Path)
			if err != nil {
				t.Error(err)
				results <- nil
				return
			}
			results <- &result.Project.Scenes[0]
		}()
	}
	close(start)
	first := <-results
	for range readers - 1 {
		if next := <-results; next != first {
			t.Error("concurrent requests decoded separate snapshots")
		}
	}
}

func TestManifestCacheDetectsSameTickRewrite(t *testing.T) {
	saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	updated := bytes.Replace(data, []byte("Willow Bank"), []byte("Willow Pond"), 1)
	if bytes.Equal(updated, data) {
		t.Fatal("expected different fixture bytes")
	}
	if err := os.WriteFile(saved.Path, updated, 0600); err != nil {
		t.Fatal(err)
	}
	state, err := statManifest(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	// Model the same file, size, modification and metadata times seen on Windows
	// when an in-place rewrite restores its mtime within one filesystem tick.
	state.observedTick = 1
	cache := ManifestCache{state: state, saved: saved}
	current, err := cache.Read(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if current.Revision == saved.Revision || current.Project.Scenes[0].Name != "Willow Pond" {
		t.Fatal("cache served the previous manifest from the same timestamp tick")
	}
}
