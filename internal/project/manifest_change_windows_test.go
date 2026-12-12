package project

import (
	"path/filepath"
	"testing"
)

func TestManifestMetadataTracksAtomicReplacement(t *testing.T) {
	if ntQueryInformationByName.Find() != nil {
		t.Skip("Windows has no by-name file information query")
	}
	saved, err := CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	before, err := statManifest(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !before.matches(before) || before.observedTick == 0 {
		t.Fatal("metadata probe did not return a Windows cache key")
	}

	var cache ManifestCache
	if _, err := cache.Read(saved.Path); err != nil {
		t.Fatal(err)
	}
	updated, err := ApplySceneAction(saved.Path, saved.Project.Scenes[0].ID, SceneActionInput{
		BaseRevision: saved.Revision, Action: "rename", Name: "Renamed",
	})
	if err != nil {
		t.Fatal(err)
	}
	after, err := statManifest(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !after.matches(after) || after.identity == before.identity {
		t.Fatal("metadata probe did not identify the replacement")
	}
	current, err := cache.Read(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if current.Revision != updated.Revision || current.Project.Scenes[0].Name != "Renamed" {
		t.Fatal("cache did not return the replacement manifest")
	}
}
