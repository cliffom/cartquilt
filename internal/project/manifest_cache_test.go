package project

import (
	"os"
	"path/filepath"
	"testing"
)

func TestManifestCacheSharesOneSnapshotAcrossConcurrentReads(t *testing.T) {
	saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	file, err := os.Open(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		t.Fatal(err)
	}
	_, cacheable := manifestChangeTime(file, info)
	file.Close()
	if !cacheable {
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
