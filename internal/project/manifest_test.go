package project

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestLegacyManifestStaysInPlace(t *testing.T) {
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "project.json")
	original := []byte(`{"version":1,"id":"dovers-quest","name":"Dover's Quest","scenes":[]}`)
	if err := os.WriteFile(path, original, privateFileMode); err != nil {
		t.Fatal(err)
	}
	if _, err := Create(CreateInput{Name: "Another project", Path: dir}); !errors.Is(err, ErrExists) {
		t.Fatalf("creating alongside a legacy project: %v", err)
	}
	got, err := os.ReadFile(path)
	if err != nil || string(got) != string(original) {
		t.Fatalf("legacy manifest changed during create: %q, %v", got, err)
	}
	opened, err := Open(OpenInput{Path: dir})
	if err != nil || opened.Path != path {
		t.Fatalf("open legacy folder: %+v, %v", opened, err)
	}
	edit, err := AddScene(opened.Path, AddSceneInput{BaseRevision: opened.Revision, Name: "Harbor", Width: 10, Height: 8})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []string{path, dir} {
		saved, err := Open(OpenInput{Path: input})
		if err != nil || saved.Path != path || saved.Revision != edit.Revision || len(saved.Project.Scenes) != 1 {
			t.Fatalf("reopen %s: %+v, %v", input, saved, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "cartquilt.json")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("unexpected canonical manifest after legacy edit: %v", err)
	}
}

func TestInvalidLegacySceneStillBlocksCreation(t *testing.T) {
	const scene = `{"id":"harbor","name":"Harbor","width":10,"height":8,"actors":[]}`
	for name, scenes := range map[string]string{
		"duplicate scene ID": "[" + scene + "," + scene + "]",
		"wrong field type":   `[{"id":"harbor","name":"Harbor","width":"ten","height":8,"actors":[]}]`,
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "project.json")
			original := `{"version":1,"id":"dovers-quest","name":"Dover's Quest","scenes":` + scenes + "}"
			if err := os.WriteFile(path, []byte(original), privateFileMode); err != nil {
				t.Fatal(err)
			}
			if _, err := Open(OpenInput{Path: dir}); err == nil {
				t.Fatal("opened a legacy project with an invalid scene")
			}
			if _, err := Create(CreateInput{Name: "New", Path: dir}); !errors.Is(err, ErrExists) {
				t.Errorf("want a project conflict, got %v", err)
			}
			if _, err := os.Lstat(filepath.Join(dir, "cartquilt.json")); !errors.Is(err, os.ErrNotExist) {
				t.Errorf("unexpected canonical manifest: %v", err)
			}
			if data, err := os.ReadFile(path); err != nil || string(data) != original {
				t.Errorf("legacy manifest changed: %q, %v", data, err)
			}
		})
	}
}

func TestExistingCanonicalManifestIsNeverReplaced(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "cartquilt.json")
	if err := os.WriteFile(path, []byte("unfinished edit"), privateFileMode); err != nil {
		t.Fatal(err)
	}
	if _, err := Create(CreateInput{Name: "New", Path: dir}); !errors.Is(err, ErrExists) {
		t.Fatalf("creating over existing manifest: %v", err)
	}
	got, err := os.ReadFile(path)
	if err != nil || string(got) != "unfinished edit" {
		t.Fatalf("existing file changed: %q, %v", got, err)
	}
}

func TestConcurrentCreateInExistingFolder(t *testing.T) {
	parent, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(parent, "Dover's Quest")
	if err := os.Mkdir(dir, privateFolderMode); err != nil {
		t.Fatal(err)
	}
	for name, contents := range map[string]string{"project.json": "{ \"tool\": \"other\" }\n", "notes.txt": "keep this"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(contents), privateFileMode); err != nil {
			t.Fatal(err)
		}
	}
	results := make(chan error, 2)
	start := make(chan struct{})
	for range 2 {
		go func() {
			<-start
			_, err := Create(CreateInput{Name: "Dover's Quest", Path: dir})
			results <- err
		}()
	}
	close(start)
	first, second := <-results, <-results
	if first != nil {
		first, second = second, first
	}
	if first != nil || !errors.Is(second, ErrExists) {
		t.Fatalf("want one successful create and one conflict, got %v, %v", first, second)
	}
	opened, err := Open(OpenInput{Path: dir})
	if err != nil || opened.Path != filepath.Join(dir, "cartquilt.json") {
		t.Fatalf("open with unrelated project.json: %+v, %v", opened, err)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "notes.txt")); err != nil || string(data) != "keep this" {
		t.Fatalf("lost existing notes: %q, %v", data, err)
	}
}

func TestReopenResolvedManifestWithoutFilenameExtension(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "manifest")
	if err := os.WriteFile(target, []byte(`{"version":1,"id":"room","name":"Room","scenes":[]}`), privateFileMode); err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(dir, "cartquilt.json")
	if err := os.Symlink("manifest", alias); err != nil {
		t.Fatal(err)
	}
	first, err := Open(OpenInput{Path: alias})
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(OpenInput{Path: first.Path})
	if err != nil || filepath.Base(first.Path) != "manifest" || reopened.Path != first.Path || reopened.Revision != first.Revision {
		t.Fatalf("reopen resolved manifest %q: %+v, %v", first.Path, reopened, err)
	}
}
