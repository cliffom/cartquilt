package project

import (
	"os"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var ntQueryInformationByName = windows.NewLazySystemDLL("ntdll.dll").NewProc("NtQueryInformationByName")

// FILE_STAT_INFORMATION, returned by NtQueryInformationByName since Windows 10
// version 1709. This query does not keep a file handle open during saves.
type windowsManifestStat struct {
	id, created, accessed, modified, changed, allocated, size int64
	attributes, reparseTag, links, effectiveAccess            uint32
}

func queryManifestByName(path string) (windowsManifestStat, bool) {
	var stat windowsManifestStat
	if ntQueryInformationByName.Find() != nil {
		return stat, false
	}
	// The caller supplies the absolute, resolved manifest path. Convert the
	// DOS or UNC prefix to the corresponding NT object-manager namespace.
	path = strings.TrimPrefix(path, `\\?\`)
	if unc, ok := strings.CutPrefix(path, `\\`); ok {
		path = `UNC\` + unc
	}
	name, err := windows.NewNTUnicodeString(`\??\` + path)
	if err != nil {
		return stat, false
	}
	attrs := windows.OBJECT_ATTRIBUTES{ObjectName: name, Attributes: windows.OBJ_CASE_INSENSITIVE}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	var result windows.IO_STATUS_BLOCK
	const fileStatInformation = 68
	status, _, _ := syscall.SyscallN(ntQueryInformationByName.Addr(), uintptr(unsafe.Pointer(&attrs)),
		uintptr(unsafe.Pointer(&result)), uintptr(unsafe.Pointer(&stat)), unsafe.Sizeof(stat), fileStatInformation)
	return stat, windows.NTStatus(status) == windows.STATUS_SUCCESS
}

func statManifest(path string) (manifestState, error) {
	if stat, ok := queryManifestByName(path); ok && stat.id != 0 && stat.changed != 0 {
		modified := windows.Filetime{LowDateTime: uint32(stat.modified), HighDateTime: uint32(stat.modified >> 32)}
		return manifestState{
			observedTick: windows.DurationSinceBoot(),
			regular:      stat.attributes&(windows.FILE_ATTRIBUTE_DIRECTORY|windows.FILE_ATTRIBUTE_DEVICE) == 0,
			size:         stat.size,
			modified:     time.Unix(0, modified.Nanoseconds()),
			change:       [2]int64{stat.changed},
			identity:     [2]uint64{uint64(stat.id), uint64(stat.created)},
		}, nil
	}

	// Older Windows versions and some filesystems do not provide this query.
	// Preserve loading and validation without reusing a cached revision.
	info, err := os.Stat(path)
	if err != nil {
		return manifestState{}, err
	}
	return manifestState{regular: info.Mode().IsRegular()}, nil
}

// Let another writer replace the manifest while a digest is being read.
func openManifestForDigest(path string) (*os.File, error) {
	// The cache supplies a canonical absolute path, including long UNC names.
	if !strings.HasPrefix(path, `\\?\`) {
		if unc, ok := strings.CutPrefix(path, `\\`); ok {
			path = `\\?\UNC\` + unc
		} else {
			path = `\\?\` + path
		}
	}
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	handle, err := windows.CreateFile(name, windows.GENERIC_READ,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, &os.PathError{Op: "open", Path: path, Err: err}
	}
	return os.NewFile(uintptr(handle), path), nil
}
