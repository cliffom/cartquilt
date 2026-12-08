package main

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/w32"
	"golang.org/x/sys/windows"
)

const (
	updateHelperEnv  = "CARTQUILT_UPDATE_HELPER"
	updateCleanupEnv = "CARTQUILT_UPDATE_CLEANUP"
)

var windowsUpdateFiles = []string{"Cartquilt.exe", "bin/cartquilt.exe"}

func windowsInstallRoot() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	root := filepath.Dir(exe)
	if !strings.EqualFold(filepath.Base(exe), "Cartquilt.exe") {
		return "", errors.New("open Cartquilt from its extracted release folder")
	}
	for _, name := range []string{"bin", "bin/cartquilt.exe"} {
		info, err := os.Lstat(filepath.Join(root, name))
		if err != nil || (name == "bin" && !info.IsDir()) || (name != "bin" && !info.Mode().IsRegular()) {
			return "", errors.New("the installed bin/cartquilt.exe is missing; extract the complete release ZIP")
		}
	}
	return root, nil
}

func prepareDesktopUpdate(ctx context.Context, archive string) error {
	if _, err := windowsInstallRoot(); err != nil {
		return err
	}
	z, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer z.Close()
	dir := filepath.Join(filepath.Dir(archive), "unpacked")
	for _, name := range windowsUpdateFiles {
		if err := ctx.Err(); err != nil {
			return err
		}
		f, err := z.Open(name)
		if err != nil {
			return err
		}
		err = writeUpdateExecutable(filepath.Join(dir, name), f)
		f.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func writeUpdateExecutable(path string, src io.Reader) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o700)
	if err != nil {
		return err
	}
	n, err := io.Copy(f, io.LimitReader(src, (512<<20)+1))
	closeErr := f.Close()
	if n == 0 || n > 512<<20 {
		return errors.New("invalid update executable size")
	}
	return errors.Join(err, closeErr)
}

func applyDesktopUpdate(engine *updater.Updater, quit func()) error {
	root, err := windowsInstallRoot()
	if err != nil {
		return err
	}
	stage := filepath.Dir(engine.DownloadedPath())
	self, err := os.Open(filepath.Join(root, "Cartquilt.exe"))
	if err != nil {
		return err
	}
	defer self.Close()

	// Run a copy outside the install paths so Windows can replace both
	// executables once the current GUI has shut down.
	helper := filepath.Join(stage, "helper.exe")
	if err := writeUpdateExecutable(helper, self); err != nil {
		os.Remove(helper)
		return err
	}
	cmd := exec.Command(helper, root, strconv.Itoa(os.Getpid()))
	cmd.Env = append(os.Environ(), updateHelperEnv+"=1")
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.DETACHED_PROCESS | windows.CREATE_NEW_PROCESS_GROUP}
	if err := cmd.Start(); err != nil {
		os.Remove(helper)
		return err
	}
	_ = cmd.Process.Release()
	quit()
	return nil
}

func handleDesktopUpdateHelper() {
	if os.Getenv(updateHelperEnv) != "1" {
		cleanupWindowsUpdate()
		return
	}
	os.Unsetenv(updateHelperEnv)
	if len(os.Args) != 3 {
		os.Exit(2)
	}
	root := os.Args[1]
	pid, err := strconv.Atoi(os.Args[2])
	self, exeErr := os.Executable()
	stage := filepath.Dir(self)
	if err != nil || exeErr != nil || pid <= 0 || filepath.Dir(stage) != root ||
		filepath.Base(self) != "helper.exe" || !strings.HasPrefix(filepath.Base(stage), "wails-update-") {
		os.Exit(2)
	}
	if err := waitForUpdateProcess(uint32(pid)); err != nil {
		w32.MessageBox(0, "Cartquilt did not exit in time. Close any open Cartquilt windows and try again.\n\n"+err.Error(), "Update could not restart Cartquilt", 0)
		os.Exit(1)
	}
	err = replaceWindowsUpdate(root, stage, func() error {
		return launchWindowsUpdate(root, stage)
	})
	if err != nil {
		var rollback *windowsRollbackError
		if !errors.As(err, &rollback) {
			err = errors.Join(err, launchWindowsUpdate(root, stage))
		}
		w32.MessageBox(0, "Close Cartquilt and its command-line tools before retrying. You can also extract a fresh copy of Cartquilt.\n\n"+err.Error(), "Update could not be applied", 0)
		os.Exit(1)
	}
	os.Exit(0)
}

func waitForUpdateProcess(pid uint32) error {
	process, err := windows.OpenProcess(windows.SYNCHRONIZE, false, pid)
	if errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		return nil // The parent already exited.
	}
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	result, err := windows.WaitForSingleObject(process, 30_000)
	if err != nil {
		return err
	}
	if result != windows.WAIT_OBJECT_0 {
		return errors.New("timed out waiting for the update process")
	}
	return nil
}

type windowsRollbackError struct{ error }

func replaceWindowsUpdate(root, stage string, launch func() error) (err error) {
	backup := filepath.Join(stage, "backup")
	if err := os.MkdirAll(filepath.Join(backup, "bin"), 0o700); err != nil {
		return err
	}
	var moved, installed []string
	defer func() {
		if err == nil {
			return
		}
		for _, name := range installed {
			_ = os.Remove(filepath.Join(root, name))
		}
		for _, name := range moved {
			if restoreErr := os.Rename(filepath.Join(backup, name), filepath.Join(root, name)); restoreErr != nil {
				err = &windowsRollbackError{errors.Join(err, fmt.Errorf("restore %s from %s: %w", name, backup, restoreErr))}
			}
		}
	}()
	for _, name := range windowsUpdateFiles {
		target := filepath.Join(root, name)
		if err := os.Rename(target, filepath.Join(backup, name)); err != nil {
			return err
		}
		moved = append(moved, name)
		if err := os.Rename(filepath.Join(stage, "unpacked", name), target); err != nil {
			return err
		}
		installed = append(installed, name)
	}
	return launch()
}

func launchWindowsUpdate(root, stage string) error {
	cmd := exec.Command(filepath.Join(root, "Cartquilt.exe"))
	cmd.Dir = root
	cmd.Env = append(os.Environ(), updateCleanupEnv+"="+filepath.Base(stage)+":"+strconv.Itoa(os.Getpid()))
	if err := cmd.Start(); err != nil {
		return err
	}
	_ = cmd.Process.Release()
	return nil
}

func cleanupWindowsUpdate() {
	value := os.Getenv(updateCleanupEnv)
	os.Unsetenv(updateCleanupEnv)
	name, pidText, ok := strings.Cut(value, ":")
	pid, err := strconv.ParseUint(pidText, 10, 32)
	if !ok || err != nil || pid == 0 || filepath.Base(name) != name || !strings.HasPrefix(name, "wails-update-") {
		return
	}
	root, err := windowsInstallRoot()
	if err != nil {
		return
	}
	go func() {
		if waitForUpdateProcess(uint32(pid)) == nil {
			for range 10 {
				if os.RemoveAll(filepath.Join(root, name)) == nil {
					return
				}
				time.Sleep(200 * time.Millisecond)
			}
		}
	}()
}
