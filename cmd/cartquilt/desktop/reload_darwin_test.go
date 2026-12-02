package main

import (
	"context"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestSupersededWebKitReload(t *testing.T) {
	// WebKit needs the process main thread and an AppKit run loop.
	binary := filepath.Join(t.TempDir(), "reload-test")
	build := exec.Command("xcrun", "clang", "-fblocks", "-I.", "-framework", "Cocoa", "-framework", "WebKit",
		"reload_darwin.m", "testdata/superseded_reload.m", "-o", binary)
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build native test: %v\n%s", err, out)
	}
	for _, mode := range []string{"reload", "force-reload"} {
		for _, scenario := range []string{"before-start", "after-start", "cancel-replacement", "cancel-before-start"} {
			t.Run(mode+"/"+scenario, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
				defer cancel()
				if out, err := exec.CommandContext(ctx, binary, mode, scenario).CombinedOutput(); err != nil {
					t.Fatalf("native reload: %v\n%s", err, out)
				}
			})
		}
	}
}
