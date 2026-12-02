package project

import (
	"errors"
	"image/png"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestStarterProjectsRejectEachOthersEdits(t *testing.T) {
	parent := t.TempDir()
	a, err := CreateStarter(filepath.Join(parent, "A"))
	if err != nil {
		t.Fatal(err)
	}
	b, err := CreateStarter(filepath.Join(parent, "B"))
	if err != nil {
		t.Fatal(err)
	}
	if a.Project.ID == b.Project.ID || a.Revision == b.Revision {
		t.Fatal("two starter folders share a project ID or revision")
	}
	_, err = ApplySceneAction(b.Path, "willow-bank", SceneActionInput{
		BaseRevision: a.Revision, Action: "rename", Name: "Edited in A",
	})
	if !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("edit from the first starter returned %v", err)
	}
	reopened, err := Load(b.Path)
	if err != nil || reopened.Revision != b.Revision {
		t.Fatalf("second starter changed after rejecting the edit: %v", err)
	}
	for _, scene := range reopened.Project.Scenes {
		names := []string{scene.Art}
		for _, actor := range scene.Actors {
			names = append(names, actor.Sprite)
		}
		for _, name := range names {
			if name == "" {
				continue
			}
			f, err := os.Open(filepath.Join(filepath.Dir(b.Path), name))
			if err != nil {
				t.Fatal(err)
			}
			_, err = png.Decode(f)
			f.Close()
			if err != nil {
				t.Fatalf("decode starter artwork %s: %v", name, err)
			}
		}
	}
}

func TestStarterPreservesClaimedDestination(t *testing.T) {
	parent := t.TempDir()
	dest := filepath.Join(parent, "Threadvale")
	if err := os.Mkdir(dest, privateFolderMode); err != nil {
		t.Fatal(err)
	}
	if _, err := CreateStarter(dest); err == nil {
		t.Fatal("replaced an existing empty directory")
	}
	sentinel := filepath.Join(dest, "willow.png")
	if err := os.WriteFile(sentinel, []byte("another writer"), privateFileMode); err != nil {
		t.Fatal(err)
	}
	if _, err := CreateStarter(dest); err == nil {
		t.Fatal("replaced an existing project folder")
	}
	data, err := os.ReadFile(sentinel)
	if err != nil || string(data) != "another writer" {
		t.Fatalf("other writer's file changed: %q, %v", data, err)
	}
	if entries, err := os.ReadDir(parent); err != nil || len(entries) != 1 {
		t.Fatalf("staging directories left behind: %v, %v", entries, err)
	}
}

func TestConcurrentStarterCreationPublishesOneProject(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Threadvale")
	start := make(chan struct{})
	var wg sync.WaitGroup
	var results [2]Saved
	var errs [2]error
	for i := range results {
		wg.Go(func() {
			<-start
			results[i], errs[i] = CreateStarter(dir)
		})
	}
	close(start)
	wg.Wait()
	if (errs[0] == nil) == (errs[1] == nil) {
		t.Fatalf("expected one successful creation: %v", errs)
	}
	for i, saved := range results {
		if errs[i] == nil {
			reopened, err := Open(OpenInput{Path: dir})
			if err != nil || reopened.Revision != saved.Revision {
				t.Fatalf("winning project changed: %v", err)
			}
		}
	}
}
