package testutil

import (
	"errors"
	"os"
	"runtime"
	"syscall"
	"testing"
)

// Symlink skips the calling test if the filesystem or Windows account cannot create links.
func Symlink(t *testing.T, target, link string) {
	t.Helper()
	err := os.Symlink(target, link)
	const privilegeNotHeld = syscall.Errno(1314) // Windows ERROR_PRIVILEGE_NOT_HELD
	if errors.Is(err, errors.ErrUnsupported) || (runtime.GOOS == "windows" && errors.Is(err, privilegeNotHeld)) {
		t.Skipf("symlinks unavailable: %v", err)
	}
	if err != nil {
		t.Fatal(err)
	}
}
