package project

import (
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

func manifestChangeTime(file *os.File, _ os.FileInfo) ([2]int64, bool) {
	// FILE_BASIC_INFO includes the metadata change time, which File.Stat omits.
	var basic struct {
		creationTime, accessTime, writeTime, changeTime int64
		attributes                                      uint32
		_                                               uint32
	}
	err := windows.GetFileInformationByHandleEx(windows.Handle(file.Fd()), windows.FileBasicInfo,
		(*byte)(unsafe.Pointer(&basic)), uint32(unsafe.Sizeof(basic)))
	return [2]int64{basic.changeTime}, err == nil && basic.changeTime != 0
}
