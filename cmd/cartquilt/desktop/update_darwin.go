package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/wailsapp/wails/v3/pkg/updater"
)

func desktopInstallForExecutable(exe string) (desktopUpdateInstall, error) {
	exe, err := filepath.EvalSymlinks(exe)
	if err != nil {
		return desktopUpdateInstall{}, err
	}
	const bundleExecutable = ".app/Contents/MacOS/Cartquilt"
	if !strings.HasSuffix(exe, bundleExecutable) {
		return desktopUpdateInstall{}, errors.New("open Cartquilt from its installed application bundle")
	}
	bundle := strings.TrimSuffix(exe, bundleExecutable) + ".app"
	root := filepath.Dir(bundle)
	for dir := root; dir != filepath.Dir(dir); dir = filepath.Dir(dir) {
		if strings.EqualFold(filepath.Ext(dir), ".app") {
			return desktopUpdateInstall{}, errors.New("move Cartquilt out of the enclosing application bundle before updating")
		}
	}
	return desktopUpdateInstall{
		exe: exe, root: root, lock: filepath.Join(root, "."+filepath.Base(bundle)+".update.lock"),
		files: []updateFile{{staged: "Cartquilt.app", target: filepath.Base(bundle)}},
	}, nil
}

func prepareDesktopUpdate(ctx context.Context, archive string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if _, err := desktopInstallForExecutable(exe); err != nil {
		return err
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
	return nil
}

func applyDesktopUpdate(engine *updater.Updater, running os.FileInfo, quit func()) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	install, err := desktopInstallForExecutable(exe)
	if err != nil {
		return err
	}
	// Adopt the canonical parent spelling in case Wails staged through a
	// symlink such as /var. The replacement is still a same-volume rename.
	stage, err := filepath.EvalSymlinks(filepath.Dir(engine.DownloadedPath()))
	if err != nil {
		return err
	}
	return startDesktopUpdate(install, running, stage, quit)
}

func desktopUpdateCommand(install desktopUpdateInstall, _ string, _ io.Reader, args []string) (*exec.Cmd, error) {
	cmd := newUpdateCommand(install.exe, args)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	return cmd, nil
}

func isDesktopUpdateHelper(install desktopUpdateInstall, _ string) bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	self, err := filepath.EvalSymlinks(exe)
	return err == nil && self == install.exe
}

func waitForUpdateProcess(pid uint32) error {
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		err := syscall.Kill(int(pid), 0)
		if errors.Is(err, syscall.ESRCH) {
			return nil
		}
		if err != nil {
			return err
		}
		time.Sleep(50 * time.Millisecond)
	}
	return errors.New("timed out waiting for the update process")
}

func launchDesktopUpdate(install desktopUpdateInstall, _ string) error {
	bundle := filepath.Join(install.root, install.files[0].target)
	if output, err := exec.Command("/usr/bin/open", "-n", bundle).CombinedOutput(); err != nil {
		return fmt.Errorf("open Cartquilt: %w: %s", err, output)
	}
	return nil
}

func cleanupDesktopUpdate() {}

func finishDesktopUpdate(stage string, err error) {
	var rollback *updateRollbackError
	if !errors.As(err, &rollback) {
		_ = os.RemoveAll(stage)
	}
}

func showDesktopUpdateFailure(err error) {
	message := "Cartquilt could not finish updating. Check that the app is in a writable location or download a fresh copy from GitHub Releases.\n\n" + err.Error()
	// Pass the diagnostic as data so it cannot change the script.
	script := `on run argv
display alert "Cartquilt update failed" message (item 1 of argv) as critical
end run`
	if alertErr := exec.Command("/usr/bin/osascript", "-e", script, message).Run(); alertErr != nil {
		fmt.Fprintln(os.Stderr, message)
	}
}
