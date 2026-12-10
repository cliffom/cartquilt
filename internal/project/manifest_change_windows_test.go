package project

import (
	"path/filepath"
	"testing"
)

func TestManifestMetadataHandleAllowsAtomicReplacement(t *testing.T) {
	saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	state, err := statManifest(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if state.change == [2]int64{} {
		t.Fatal("metadata probe did not return a Windows change timestamp")
	}
	metadata, err := openManifestMetadata(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	defer metadata.Close()

	if _, err := ApplySceneAction(saved.Path, saved.Project.Scenes[0].ID, SceneActionInput{
		BaseRevision: saved.Revision, Action: "rename", Name: "Renamed",
	}); err != nil {
		t.Fatalf("save with an open metadata handle: %v", err)
	}
	current, err := Load(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if current.Revision == saved.Revision || current.Project.Scenes[0].Name != "Renamed" {
		t.Fatal("replacement did not persist the renamed scene")
	}
}
