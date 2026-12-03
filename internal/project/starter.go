package project

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// The release template is independent of the examples people edit in a checkout.
//
//go:embed threadvale/project.json
var threadvaleManifest []byte

//go:embed threadvale/courier.png threadvale/loom.png threadvale/willow.png
var threadvaleArtwork embed.FS

// CreateStarter publishes an editable Threadvale project at a new path.
func CreateStarter(path string) (Saved, error) {
	dir, err := filepath.Abs(path)
	if err != nil {
		return Saved{}, err
	}
	parent, err := filepath.EvalSymlinks(filepath.Dir(dir))
	if err != nil {
		return Saved{}, err
	}
	dir = filepath.Join(parent, filepath.Base(dir))
	stage, err := os.MkdirTemp(parent, ".cartquilt-starter-*")
	if err != nil {
		return Saved{}, fmt.Errorf("prepare starter project: %w", err)
	}
	defer os.RemoveAll(stage)

	var manifest map[string]json.RawMessage
	if err := json.Unmarshal(threadvaleManifest, &manifest); err != nil {
		return Saved{}, fmt.Errorf("read bundled Threadvale project: %w", err)
	}
	if manifest == nil {
		return Saved{}, fmt.Errorf("bundled Threadvale manifest must be an object")
	}
	artwork, err := fs.Sub(threadvaleArtwork, "threadvale")
	if err != nil {
		return Saved{}, err
	}
	if err := os.CopyFS(stage, artwork); err != nil {
		return Saved{}, fmt.Errorf("copy starter artwork: %w", err)
	}
	// Keep scene IDs, references, and any additional manifest fields from the template.
	manifest["id"], err = json.Marshal(newObjectID("project"))
	if err != nil {
		return Saved{}, err
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return Saved{}, err
	}
	if err := os.WriteFile(filepath.Join(stage, manifestFilename), append(data, '\n'), privateFileMode); err != nil {
		return Saved{}, err
	}
	saved, err := Open(OpenInput{Path: stage})
	if err != nil {
		return Saved{}, err
	}
	if err := publishStarter(stage, dir); err != nil {
		return Saved{}, fmt.Errorf("create starter in a new folder at %s: %w", dir, err)
	}
	saved.Path = filepath.Join(dir, manifestFilename)
	return saved, nil
}
