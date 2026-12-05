package project

import "golang.org/x/sys/windows"

func publishStarter(stage, dir string) error {
	return moveNewPath(stage, dir)
}

func publishNewManifest(candidate, path string) error {
	return moveNewPath(candidate, path)
}

// Both paths are on the same volume. Zero flags forbid replacing an existing destination.
func moveNewPath(source, destination string) error {
	from, err := windows.UTF16PtrFromString(source)
	if err != nil {
		return err
	}
	to, err := windows.UTF16PtrFromString(destination)
	if err != nil {
		return err
	}
	return windows.MoveFileEx(from, to, 0)
}
