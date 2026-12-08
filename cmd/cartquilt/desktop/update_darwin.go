package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/updater"
)

func prepareDesktopUpdate(ctx context.Context, archive string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, err = filepath.EvalSymlinks(exe)
	if err != nil {
		return err
	}
	if !strings.HasSuffix(exe, ".app/Contents/MacOS/Cartquilt") {
		return fmt.Errorf("open Cartquilt from its installed application bundle")
	}

	return unpackMacUpdate(ctx, archive)
}

func unpackMacUpdate(ctx context.Context, archive string) error {
	dir := filepath.Join(filepath.Dir(archive), "unpacked")
	bundle := filepath.Join(dir, "Cartquilt.app")
	for _, command := range []*exec.Cmd{
		exec.CommandContext(ctx, "/usr/bin/ditto", "-x", "-k", archive, dir),
		exec.CommandContext(ctx, "/usr/bin/codesign", "--verify", "--deep", "--strict", bundle),
	} {
		if output, err := command.CombinedOutput(); err != nil {
			return fmt.Errorf("%s: %w: %s", filepath.Base(command.Path), err, output)
		}
	}
	// Wails restarts from the staged path it originally assigned to the ZIP.
	// Keep the extracted bundle on that same filesystem for a metadata-preserving rename.
	if err := os.Remove(archive); err != nil {
		return err
	}
	return os.Rename(bundle, archive)
}

func applyDesktopUpdate(engine *updater.Updater, _ func()) error {
	return engine.Restart(context.Background())
}

func handleDesktopUpdateHelper() {}
