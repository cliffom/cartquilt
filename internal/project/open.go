package project

import (
	"bufio"
	"fmt"
	"io"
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
	return OpenPath(input.Path)
}

// ChangedManifestRevision checks a canonical manifest path previously returned by Open.
// Cartquilt replaces the manifest on save, so an unchanged file needs no decoding.
func ChangedManifestRevision(path string, previous os.FileInfo) (string, os.FileInfo, error) {
	info, err := os.Stat(path)
	if err != nil {
		return "", nil, err
	}
	if previous != nil && info.Size() == previous.Size() && info.ModTime().Equal(previous.ModTime()) && os.SameFile(info, previous) {
		return "", previous, nil
	}
	saved, err := OpenPath(path)
	return saved.Revision, info, err
}

// OpenPath accepts the relative paths supported by the command-line editor.
func OpenPath(path string) (Saved, error) {
	path, err := canonicalPath(path)
	if err != nil {
		return Saved{}, fmt.Errorf("open project: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return Saved{}, fmt.Errorf("open project: %w", err)
	}
	if info.IsDir() {
		path, err = manifestInFolder(path)
		if err != nil {
			return Saved{}, err
		}
		path, err = canonicalPath(path)
		if err != nil {
			return Saved{}, fmt.Errorf("open project manifest: %w", err)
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
	file, err := os.Open(path)
	if err != nil {
		return Saved{}, err
	}
	defer file.Close()
	snapshot, err := loadManifestCandidate(file)
	if err != nil {
		if filepath.Ext(path) != ".json" {
			return Saved{}, fmt.Errorf("%w: choose a saved project JSON file: %w", ErrInvalidInput, err)
		}
		return Saved{}, fmt.Errorf("load Cartquilt project: %w", err)
	}
	return Saved{Snapshot: snapshot, Path: path}, nil
}

// Inspect the first JSON token before reading an arbitrary file in full. Rewind
// valid candidates so the revision still covers every byte of the manifest.
func loadManifestCandidate(file io.ReadSeeker) (Snapshot, error) {
	reader := bufio.NewReader(file)
	for {
		b, err := reader.ReadByte()
		if err != nil {
			return Snapshot{}, err
		}
		switch b {
		case ' ', '\t', '\r', '\n':
			continue
		case '{':
		default:
			return Snapshot{}, fmt.Errorf("expected a project JSON object")
		}
		break
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return Snapshot{}, err
	}
	data, err := io.ReadAll(file)
	if err != nil {
		return Snapshot{}, err
	}
	return decodeSnapshot(data)
}

// Resolve the complete filename before deriving a project directory. A manifest
// symlink may live in a different directory from the project it opens.
func canonicalPath(path string) (string, error) {
	if !filepath.IsAbs(path) {
		// Resolve only the anchor. Join or Abs on the whole path would
		// discard a symlink followed by "..".
		volume := filepath.VolumeName(path)
		anchor := volume + "."
		path = path[len(volume):]
		if len(path) > 0 && os.IsPathSeparator(path[0]) {
			anchor = string(os.PathSeparator)
			path = path[1:]
		}
		dir, err := filepath.Abs(anchor)
		if err != nil {
			return "", err
		}
		if !os.IsPathSeparator(dir[len(dir)-1]) {
			dir += string(os.PathSeparator)
		}
		path = dir + path
	}
	return filepath.EvalSymlinks(path)
}

func loadManifest(path string) (Saved, error) {
	path, err := canonicalPath(path)
	if err != nil {
		return Saved{}, err
	}
	snapshot, err := Load(path)
	if err != nil {
		return Saved{}, fmt.Errorf("load Cartquilt project: %w", err)
	}
	return Saved{Snapshot: snapshot, Path: path}, nil
}
