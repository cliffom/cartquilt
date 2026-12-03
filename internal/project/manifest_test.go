package project

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"cartquilt/internal/testutil"
)

func TestShippedExamplesOpen(t *testing.T) {
	for _, name := range []string{"forest-path", "lockkeepers-crossing", "reedwater-quay", "threadvale"} {
		t.Run(name, func(t *testing.T) {
			if _, err := OpenPath(filepath.Join("..", "..", "examples", name)); err != nil {
				t.Fatal(err)
			}
		})
	}
}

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
	testutil.Symlink(t, "manifest", alias)
	first, err := Open(OpenInput{Path: alias})
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(OpenInput{Path: first.Path})
	if err != nil || filepath.Base(first.Path) != "manifest" || reopened.Path != first.Path || reopened.Revision != first.Revision {
		t.Fatalf("reopen resolved manifest %q: %+v, %v", first.Path, reopened, err)
	}
}

func TestParentAfterDirectoryAliasSelectsTheTargetProject(t *testing.T) {
	dir := t.TempDir()
	saved, err := CreateStarter(filepath.Join(dir, "project"))
	if err != nil {
		t.Fatal(err)
	}
	subdir := filepath.Join(filepath.Dir(saved.Path), "rooms")
	if err := os.Mkdir(subdir, privateFolderMode); err != nil {
		t.Fatal(err)
	}
	testutil.Symlink(t, subdir, filepath.Join(dir, "link"))
	// The lexical parent contains an identical manifest, but no artwork.
	data, err := os.ReadFile(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	other := filepath.Join(dir, manifestFilename)
	if err := os.WriteFile(other, data, privateFileMode); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	relativeFolder := filepath.FromSlash("link/..")
	relativeFile := relativeFolder + string(os.PathSeparator) + manifestFilename
	for _, path := range []string{relativeFolder, relativeFile} {
		opened, err := OpenPath(path)
		if err != nil || opened.Path != saved.Path {
			t.Fatalf("open %s: got %q, %v", path, opened.Path, err)
		}
		absolute := dir + string(os.PathSeparator) + path
		opened, err = Open(OpenInput{Path: absolute})
		if err != nil || opened.Path != saved.Path {
			t.Fatalf("open %s: got %q, %v", absolute, opened.Path, err)
		}
	}
	if _, err := ExportTiledScene(relativeFile, "willow-bank", nil); err != nil {
		t.Fatalf("export from target project: %v", err)
	}
	edit, err := AddScene(relativeFile, AddSceneInput{BaseRevision: saved.Revision, Name: "Harbor", Width: 10, Height: 8})
	if err != nil {
		t.Fatal(err)
	}
	for path, revision := range map[string]string{other: saved.Revision, saved.Path: edit.Revision} {
		got, err := Load(path)
		if err != nil || got.Revision != revision {
			t.Errorf("%s: revision %q, want %q, error %v", path, got.Revision, revision, err)
		}
	}
}

func TestManifestProbeStopsAtBinaryHeaderAndPreservesJSONWhitespace(t *testing.T) {
	binary := strings.NewReader("PK" + strings.Repeat("x", 64*1024))
	if _, err := loadManifestCandidate(binary); err == nil || binary.Len() == 0 {
		t.Fatalf("binary input: %d unread bytes, error %v", binary.Len(), err)
	}
	data := strings.Repeat(" \t\r\n", 2048) + `{"version":1,"id":"room","name":"Room","scenes":[]}` + "\n"
	want, err := decodeSnapshot([]byte(data))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "manifest")
	if err := os.WriteFile(path, []byte(data), privateFileMode); err != nil {
		t.Fatal(err)
	}
	got, err := Open(OpenInput{Path: path})
	if err != nil || got.Revision != want.Revision {
		t.Fatalf("extensionless manifest: revision %q, want %q, error %v", got.Revision, want.Revision, err)
	}
}
