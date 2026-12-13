//go:build !windows

package project

import "os"

func openManifestForDigest(path string) (*os.File, error) {
	return os.Open(path)
}
