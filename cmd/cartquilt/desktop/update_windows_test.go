package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestWindowsUpdateReplacesBothExecutablesAndRecovers(t *testing.T) {
	for _, test := range []string{"success", "missing CLI", "failed launch"} {
		t.Run(test, func(t *testing.T) {
			root := t.TempDir()
			stage := filepath.Join(root, "wails-update-test")
			write := func(base, name, contents string) {
				t.Helper()
				path := filepath.Join(base, name)
				if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(contents), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			want := func(base, name, contents string) {
				t.Helper()
				if data, err := os.ReadFile(filepath.Join(base, name)); string(data) != contents || err != nil {
					t.Fatalf("%s = %q, %v", name, data, err)
				}
			}
			for _, name := range windowsUpdateFiles {
				write(root, name, "old "+name)
				if test != "missing CLI" || name != "bin/cartquilt.exe" {
					write(filepath.Join(stage, "unpacked"), name, "new "+name)
				}
			}
			write(root, "my-project/project.json", "saved project")
			launched := false
			install, err := desktopInstallForExecutable(filepath.Join(root, "Cartquilt.exe"))
			if err != nil {
				t.Fatal(err)
			}
			err = replaceDesktopUpdate(install, stage, func() error {
				launched = true
				for _, name := range windowsUpdateFiles {
					want(root, name, "new "+name)
				}
				if test == "failed launch" {
					return errors.New("launch failed")
				}
				return nil
			})
			if (err == nil) != (test == "success") || launched != (test != "missing CLI") {
				t.Fatalf("launch=%v error=%v", launched, err)
			}
			for _, name := range windowsUpdateFiles {
				version := "old"
				if test == "success" {
					version = "new"
				}
				want(root, name, version+" "+name)
			}
			want(root, "my-project/project.json", "saved project")
		})
	}
}

// Each probe is a separate process, matching the lock ownership of real
// update helpers. The first contender arrives while a launch might still
// fail and require rollback. The second arrives with an obsolete download.
func TestWindowsUpdateSerializesAndRejectsStaleImage(t *testing.T) {
	root := t.TempDir()
	stage := filepath.Join(root, "wails-update-first")
	gui := filepath.Join(root, "Cartquilt.exe")
	for _, name := range windowsUpdateFiles {
		for path, value := range map[string]string{
			filepath.Join(root, name):              "original " + name,
			filepath.Join(stage, "unpacked", name): "updated " + name,
		} {
			if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte(value), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	running := captureDesktopImage(gui)
	digest, err := updateImageDigest(strings.NewReader("original Cartquilt.exe"))
	if err != nil {
		t.Fatal(err)
	}
	install, err := desktopInstallForExecutable(gui)
	if err != nil {
		t.Fatal(err)
	}
	probe := func(want error) {
		t.Helper()
		exe, err := os.Executable()
		if err != nil {
			t.Fatal(err)
		}
		cmd := exec.CommandContext(t.Context(), exe, "-test.run=^TestWindowsUpdateLockChild$")
		cmd.Env = append(os.Environ(), "CARTQUILT_TEST_LOCK_ROOT="+root, "CARTQUILT_TEST_LOCK_IMAGE="+digest,
			"CARTQUILT_TEST_LOCK_RESULT="+want.Error())
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("contending helper: %v\n%s", err, out)
		}
	}
	err = withDesktopUpdateLock(install, digest, func() error {
		return replaceDesktopUpdate(install, stage, func() error {
			probe(errUpdateInProgress)
			return nil
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	if running == nil || os.SameFile(running, captureDesktopImage(gui)) {
		t.Fatal("the previously running executable must differ from the installed update")
	}
	probe(errUpdateSuperseded)
	for _, name := range windowsUpdateFiles {
		if got, err := os.ReadFile(filepath.Join(root, name)); string(got) != "updated "+name || err != nil {
			t.Fatalf("stale helper changed the installed %s: %q, %v", name, got, err)
		}
	}
}

func TestWindowsUpdateLockChild(t *testing.T) {
	root := os.Getenv("CARTQUILT_TEST_LOCK_ROOT")
	if root == "" {
		t.Skip("runs as a competing update helper")
	}
	install, err := desktopInstallForExecutable(filepath.Join(root, "Cartquilt.exe"))
	if err != nil {
		t.Fatal(err)
	}
	err = withDesktopUpdateLock(install, os.Getenv("CARTQUILT_TEST_LOCK_IMAGE"), func() error {
		t.Fatal("a competing or stale helper entered the replacement")
		return nil
	})
	if want := os.Getenv("CARTQUILT_TEST_LOCK_RESULT"); err == nil || err.Error() != want {
		t.Fatalf("got %v, want %s", err, want)
	}
}
