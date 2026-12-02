//go:build !darwin && !linux && !windows

package project

import (
	"os"
	"path/filepath"
)

// On platforms without an exclusive directory rename, reserve the destination
// and link complete files without replacement. Publish the manifest last.
// If another writer claims a name, preserve the contents of the shared folder.
func publishStarter(stage, dir string) error {
	entries, err := os.ReadDir(stage)
	if err != nil {
		return err
	}
	if err := os.Mkdir(dir, privateFolderMode); err != nil {
		return err
	}
	for _, entry := range entries {
		if entry.Name() != manifestFilename {
			if err := os.Link(filepath.Join(stage, entry.Name()), filepath.Join(dir, entry.Name())); err != nil {
				return err
			}
		}
	}
	return os.Link(filepath.Join(stage, manifestFilename), filepath.Join(dir, manifestFilename))
}
