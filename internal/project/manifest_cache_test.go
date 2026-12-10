package project

import (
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
