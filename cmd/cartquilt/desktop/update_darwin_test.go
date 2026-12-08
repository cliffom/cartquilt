package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Run against the same notarized ZIP the publication job uploads.
func TestNotarizedUpdateArchive(t *testing.T) {
	path := os.Getenv("CARTQUILT_NOTARIZED_UPDATE_ARCHIVE")
	if path == "" {
		t.Skip("requires the notarized release artifact")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	staged := filepath.Join(t.TempDir(), "Cartquilt.update")
	if err := os.WriteFile(staged, data, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := unpackMacUpdate(t.Context(), staged); err != nil {
		t.Fatal(err)
	}
	app := filepath.Join(t.TempDir(), "Cartquilt.app")
	if err := os.Rename(filepath.Join(filepath.Dir(staged), "unpacked", "Cartquilt.app"), app); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{
		{"/usr/bin/codesign", "--verify", "--deep", "--strict", app},
		{"/usr/bin/xcrun", "stapler", "validate", app},
		{"/usr/sbin/spctl", "--assess", "--type", "execute", app},
	} {
		if output, err := exec.CommandContext(t.Context(), args[0], args[1:]...).CombinedOutput(); err != nil {
			t.Fatalf("%v: %v\n%s", args, err, output)
		}
	}
}

func TestMacUpdateRejectsNestedApplicationBundles(t *testing.T) {
	root := t.TempDir()
	for _, test := range []struct {
		parent string
		nested bool
	}{
		{"Applications", false},
		{filepath.Join("Outer.app", "Contents", "Resources"), true},
		{filepath.Join("Outer.APP", "Resources"), true},
	} {
		t.Run(test.parent, func(t *testing.T) {
			exe := filepath.Join(root, test.parent, "Cartquilt.app", "Contents", "MacOS", "Cartquilt")
			if err := os.MkdirAll(filepath.Dir(exe), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(exe, []byte("original"), 0o755); err != nil {
				t.Fatal(err)
			}
			install, err := desktopInstallForExecutable(exe)
			if test.nested {
				if err == nil || !strings.Contains(err.Error(), "enclosing application bundle") {
					t.Fatalf("nested executable accepted: %+v, %v", install, err)
				}
				return
			}
			wantRoot, errRoot := filepath.EvalSymlinks(filepath.Join(root, test.parent))
			if err != nil || errRoot != nil || install.root != wantRoot || install.files[0].target != "Cartquilt.app" {
				t.Fatalf("wrong install: %+v, %v, %v", install, err, errRoot)
			}
		})
	}
}

func TestMacUpdatePreservesExistingBackupAndRollsBackFailedLaunch(t *testing.T) {
	root := t.TempDir()
	stage := filepath.Join(root, "wails-update-test")
	bundle := "Renamed Cartquilt.app"
	marker := "Contents/MacOS/Cartquilt"
	exe := filepath.Join(root, bundle, marker)
	userBackup := filepath.Join(root, bundle+".bak", marker)
	staged := filepath.Join(stage, "unpacked", "Cartquilt.app", marker)
	for path, contents := range map[string]string{exe: "old app", userBackup: "my backup", staged: "new app"} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(contents), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	assertFile := func(path, want string) {
		t.Helper()
		if got, err := os.ReadFile(path); string(got) != want || err != nil {
			t.Fatalf("%s: got %q, %v, want %q", path, got, err, want)
		}
	}
	install, err := desktopInstallForExecutable(exe)
	if err != nil {
		t.Fatal(err)
	}
	launchErr := errors.New("fixture failed to launch")
	err = replaceDesktopUpdate(install, stage, os.Rename, func() error {
		assertFile(exe, "new app")
		assertFile(userBackup, "my backup")
		return launchErr
	})
	if !errors.Is(err, launchErr) {
		t.Fatalf("got %v, want %v", err, launchErr)
	}
	assertFile(exe, "old app")
	assertFile(userBackup, "my backup")
}
