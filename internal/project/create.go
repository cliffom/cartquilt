package project

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

var (
	ErrInvalidInput = errors.New("invalid project input")
	ErrExists       = errors.New("project already exists")
)

type CreateInput struct {
	Name string `json:"name" jsonschema:"Display name for the new project"`
	Path string `json:"path" jsonschema:"Absolute project folder path; the folder may already exist and its parent must exist"`
}

type Saved struct {
	Snapshot
	Path string `json:"path" jsonschema:"Absolute path to the saved project manifest"`
}

func Create(input CreateInput) (Saved, error) {
	return create(input, true)
}

// CreateNewFolder reserves the destination chosen in the desktop New Project sheet.
func CreateNewFolder(path string) (Saved, error) {
	return create(CreateInput{Name: filepath.Base(path), Path: path}, false)
}

// CreateInEmptyFolder names a new project after the directory selected in a folder picker.
func CreateInEmptyFolder(path string) (Saved, error) {
	entries, err := os.ReadDir(path)
	if err != nil {
		return Saved{}, err
	}
	if len(entries) > 0 {
		return Saved{}, fmt.Errorf("%w: %s is not empty. Select an empty folder", ErrExists, filepath.Base(path))
	}
	return Create(CreateInput{Name: filepath.Base(path), Path: path})
}

func create(input CreateInput, allowExistingFolder bool) (Saved, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return Saved{}, fmt.Errorf("%w: enter a project name", ErrInvalidInput)
	}
	if !filepath.IsAbs(input.Path) {
		return Saved{}, fmt.Errorf("%w: enter the absolute path to a new project folder", ErrInvalidInput)
	}

	dir := filepath.Clean(input.Path)
	err := os.Mkdir(dir, privateFolderMode)
	createdDir := err == nil
	if errors.Is(err, os.ErrExist) {
		if !allowExistingFolder {
			return Saved{}, fmt.Errorf("%w: %s is already in use. Choose a different name or location", ErrExists, filepath.Base(dir))
		}
		if err := checkExistingProjectFolder(dir); err != nil {
			return Saved{}, err
		}
	} else if err != nil {
		return Saved{}, fmt.Errorf("create project folder (its parent must exist): %w", err)
	}

	result, err := saveNewProject(dir, Project{
		Version: projectVersion,
		ID:      newObjectID("project"),
		Name:    name,
		Scenes:  []Scene{},
	})
	if err != nil && createdDir {
		_ = os.Remove(dir)
	}
	return result, err
}

func checkExistingProjectFolder(dir string) error {
	info, err := os.Stat(dir)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("%w: %s is not a directory", ErrInvalidInput, dir)
	}
	path, err := manifestInFolder(dir)
	if err != nil {
		return err
	}
	if filepath.Base(path) == manifestFilename {
		return fmt.Errorf("%w: %s", ErrExists, path)
	}
	// The generic legacy filename can also belong to another application.
	info, err = os.Stat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	// Scene and asset errors belong to Open. A damaged project still owns this folder.
	var header struct {
		Version int               `json:"version"`
		ID      string            `json:"id"`
		Name    string            `json:"name"`
		Scenes  []json.RawMessage `json:"scenes"`
	}
	if json.Unmarshal(data, &header) == nil && validProjectHeader(header.Version, header.ID, header.Name, header.Scenes != nil) {
		return fmt.Errorf("%w: %s", ErrExists, path)
	}
	return nil
}

func saveNewProject(dir string, project Project) (Saved, error) {
	dir, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return Saved{}, err
	}
	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return Saved{}, err
	}
	data = append(data, '\n')
	snapshot, err := decodeSnapshot(data)
	if err != nil {
		return Saved{}, err
	}
	temp, err := writeCandidate(dir, data, privateFileMode)
	if err != nil {
		return Saved{}, err
	}
	defer os.Remove(temp)
	path := filepath.Join(dir, manifestFilename)
	// Publish a complete file without replacing any file already at the destination.
	if err := publishNewManifest(temp, path); err != nil {
		if errors.Is(err, os.ErrExist) {
			return Saved{}, fmt.Errorf("%w: %s", ErrExists, path)
		}
		return Saved{}, err
	}
	return Saved{Snapshot: snapshot, Path: path}, nil
}

func writeCandidate(dir string, data []byte, mode os.FileMode) (string, error) {
	file, err := os.CreateTemp(dir, ".project-*")
	if err != nil {
		return "", err
	}
	_, writeErr := file.Write(data)
	err = errors.Join(writeErr, file.Chmod(mode), file.Sync(), file.Close())
	if err != nil {
		_ = os.Remove(file.Name())
		return "", err
	}
	return file.Name(), nil
}
