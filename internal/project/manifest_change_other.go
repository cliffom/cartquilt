//go:build !darwin && !linux && !windows

package project

import "os"

func manifestChangeTime(*os.File, os.FileInfo) ([2]int64, bool) {
	return [2]int64{}, false
}
