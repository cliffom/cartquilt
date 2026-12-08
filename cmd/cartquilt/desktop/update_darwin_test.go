package main

import (
	"os"
	"os/exec"
	"path/filepath"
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
	if err := os.Rename(staged, app); err != nil {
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
