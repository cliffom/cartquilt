//go:build !darwin && !linux && !windows

package project

import "os"

func statManifest(path string) (manifestState, error) {
	info, err := os.Stat(path)
	return manifestState{info: info}, err
}
