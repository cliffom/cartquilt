package project

import (
	"fmt"
	"os"
	"path/filepath"
)

type OpenInput struct {
	Path string `json:"path" jsonschema:"Absolute local path to a Cartquilt project folder or its saved JSON file"`
}

// Only fall back to the legacy name when the preferred entry is absent.
func manifestInFolder(dir string) (string, error) {
	path := filepath.Join(dir, manifestFilename)
	_, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return filepath.Join(dir, legacyManifestFilename), nil
	}
	return path, err
}

func Open(input OpenInput) (Saved, error) {
	if !filepath.IsAbs(input.Path) {
		return Saved{}, fmt.Errorf("%w: enter the absolute path to a project folder or file", ErrInvalidInput)
	}
	path := filepath.Clean(input.Path)
	info, err := os.Stat(path)
	if err != nil {
		return Saved{}, fmt.Errorf("open project: %w", err)
	}
	if info.IsDir() {
		path, err = manifestInFolder(path)
		if err != nil {
			return Saved{}, err
		}
		info, err = os.Stat(path)
		if err != nil {
			return Saved{}, fmt.Errorf("open project manifest: %w", err)
		}
	}
	if !info.Mode().IsRegular() {
		return Saved{}, fmt.Errorf("%w: choose a folder containing %s or a saved JSON file", ErrInvalidInput, manifestFilename)
	}
	// A JSON alias may point at a manifest without a filename extension.
	// Its resolved path must also work when reopened from Recents.
	saved, err := loadManifest(path)
	if err != nil && filepath.Ext(path) != ".json" {
		return Saved{}, fmt.Errorf("%w: choose a saved project JSON file: %w", ErrInvalidInput, err)
	}
	return saved, err
}

// Resolve the complete filename before deriving a project directory. A manifest
// symlink may live in a different directory from the project it opens.
func canonicalManifest(path string) (string, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	return filepath.EvalSymlinks(absolute)
}

func loadManifest(path string) (Saved, error) {
	path, err := canonicalManifest(path)
	if err != nil {
		return Saved{}, err
	}
	snapshot, err := Load(path)
	if err != nil {
		return Saved{}, fmt.Errorf("load Cartquilt project: %w", err)
	}
	return Saved{Snapshot: snapshot, Path: path}, nil
}
