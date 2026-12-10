package project

import (
	"os"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

// The caller supplies the absolute, resolved manifest path.
func openManifestMetadata(path string) (*os.File, error) {
	name := path
	if !strings.HasPrefix(name, `\\?\`) {
		if unc, ok := strings.CutPrefix(name, `\\`); ok {
			name = `\\?\UNC\` + unc
		} else {
			name = `\\?\` + name
		}
	}
	utf16Name, err := windows.UTF16PtrFromString(name)
	if err != nil {
		return nil, err
	}
	// Request only attributes. A data handle on every cache hit would
	// interfere with atomic replacement.
	handle, err := windows.CreateFile(utf16Name, windows.FILE_READ_ATTRIBUTES,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil,
		windows.OPEN_EXISTING, windows.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(handle), path), nil
}

func statManifest(path string) (manifestState, error) {
	file, err := openManifestMetadata(path)
	if err != nil {
		// Still allow loading when the filesystem cannot provide this probe.
		info, err := os.Stat(path)
		return manifestState{info: info}, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return manifestState{}, err
	}
	// FILE_BASIC_INFO includes metadata change time, which File.Stat omits.
	var basic struct {
		creationTime, accessTime, writeTime, changeTime int64
		attributes                                      uint32
		_                                               uint32
	}
	state := manifestState{info: info}
	if windows.GetFileInformationByHandleEx(windows.Handle(file.Fd()), windows.FileBasicInfo,
		(*byte)(unsafe.Pointer(&basic)), uint32(unsafe.Sizeof(basic))) == nil {
		state.change = [2]int64{basic.changeTime}
	}
	return state, nil
}
