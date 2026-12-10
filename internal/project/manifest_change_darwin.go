package project

import (
	"os"
	"syscall"
)

func manifestChangeTime(_ *os.File, info os.FileInfo) ([2]int64, bool) {
	if stat, ok := info.Sys().(*syscall.Stat_t); ok {
		return [2]int64{stat.Ctimespec.Sec, stat.Ctimespec.Nsec}, true
	}
	return [2]int64{}, false
}
