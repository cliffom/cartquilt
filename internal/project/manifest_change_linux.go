package project

import (
	"os"
	"syscall"
)

func statManifest(path string) (manifestState, error) {
	info, err := os.Stat(path)
	if err != nil {
		return manifestState{}, err
	}
	state := manifestState{info: info}
	if stat, ok := info.Sys().(*syscall.Stat_t); ok {
		state.change = [2]int64{int64(stat.Ctim.Sec), int64(stat.Ctim.Nsec)}
	}
	return state, nil
}
