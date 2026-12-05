//go:build !windows

package project

import "os"

func publishNewManifest(candidate, path string) error {
	return os.Link(candidate, path)
}
