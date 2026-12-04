//go:build !release

package web

import (
	"errors"
	"io/fs"
	"os"
	"testing"
)

func TestDevelopmentStarterArtworkUsesViteSource(t *testing.T) {
	t.Chdir(t.TempDir())
	for _, dir := range []string{"web/dist/starter", "web/static/starter"} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	const tile = "starter/floor.png"
	if err := os.WriteFile("web/dist/"+tile, []byte("previous build"), 0o644); err != nil {
		t.Fatal(err)
	}
	files, err := Files()
	if err != nil {
		t.Fatal(err)
	}
	for _, contents := range []string{"source", "edited source"} {
		if err := os.WriteFile("web/static/"+tile, []byte(contents), 0o644); err != nil {
			t.Fatal(err)
		}
		data, err := fs.ReadFile(files, tile)
		if err != nil || string(data) != contents {
			t.Fatalf("read artwork = %q, %v; want %q", data, err, contents)
		}
	}
	if err := os.Remove("web/static/" + tile); err != nil {
		t.Fatal(err)
	}
	if _, err := fs.ReadFile(files, tile); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("deleted source artwork: got %v, want file not found", err)
	}
}
