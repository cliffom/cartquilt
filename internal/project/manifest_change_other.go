//go:build !darwin && !linux && !windows

package project

import "os"

func statManifest(path string) (manifestState, error) {
	info, err := os.Stat(path)
	if err != nil {
		return manifestState{}, err
	}
	return manifestState{regular: info.Mode().IsRegular()}, nil
}
