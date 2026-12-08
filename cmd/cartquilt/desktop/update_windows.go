package main

import (
	"archive/zip"
	"context"
	"errors"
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

const updateCleanupEnv = "CARTQUILT_UPDATE_CLEANUP"

// The entry point comes first so it is moved aside first and published last.
var windowsUpdateFiles = []string{"Cartquilt.exe", "bin/cartquilt.exe"}

func desktopInstallForExecutable(exe string) (desktopUpdateInstall, error) {
	root := filepath.Dir(exe)
	if !strings.EqualFold(filepath.Base(exe), "Cartquilt.exe") {
		return desktopUpdateInstall{}, errors.New("open Cartquilt from its extracted release folder")
	}
	for _, name := range []string{"bin", "bin/cartquilt.exe"} {
		info, err := os.Lstat(filepath.Join(root, name))
		if err != nil || (name == "bin" && !info.IsDir()) || (name != "bin" && !info.Mode().IsRegular()) {
			return desktopUpdateInstall{}, errors.New("the installed bin/cartquilt.exe is missing; extract the complete release ZIP")
		}
	}
	install := desktopUpdateInstall{exe: exe, root: root, lock: filepath.Join(root, ".cartquilt-update.lock")}
	for _, name := range windowsUpdateFiles {
		install.files = append(install.files, updateFile{staged: name, target: name})
	}
	return install, nil
}

func installedWindowsDesktop() (desktopUpdateInstall, error) {
	exe, err := os.Executable()
	if err != nil {
		return desktopUpdateInstall{}, err
	}
	return desktopInstallForExecutable(exe)
}

func prepareDesktopUpdate(ctx context.Context, archive string) error {
	if _, err := installedWindowsDesktop(); err != nil {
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

func applyDesktopUpdate(engine *updater.Updater, running os.FileInfo, quit func()) error {
	install, err := installedWindowsDesktop()
	if err != nil {
		return err
	}
	return startDesktopUpdate(install, running, filepath.Dir(engine.DownloadedPath()), quit)
}

func desktopUpdateCommand(_ desktopUpdateInstall, stage string, self io.Reader, args []string) (*exec.Cmd, error) {
	// Run a copy outside the install paths so Windows can replace both
	// executables once the current GUI has shut down.
	helper := filepath.Join(stage, "helper.exe")
	if err := os.Remove(helper); err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	if err := writeUpdateExecutable(helper, self); err != nil {
		_ = os.Remove(helper)
		return nil, err
	}
	cmd := newUpdateCommand(helper, args)
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.DETACHED_PROCESS | windows.CREATE_NEW_PROCESS_GROUP}
	return cmd, nil
}

func isDesktopUpdateHelper(_ desktopUpdateInstall, stage string) bool {
	exe, err := os.Executable()
	return err == nil && strings.EqualFold(exe, filepath.Join(stage, "helper.exe"))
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

func launchDesktopUpdate(install desktopUpdateInstall, stage string) error {
	cmd := exec.Command(install.exe)
	cmd.Dir = install.root
	cmd.Env = append(os.Environ(), updateCleanupEnv+"="+filepath.Base(stage)+":"+strconv.Itoa(os.Getpid()))
	if err := cmd.Start(); err != nil {
		return err
	}
	_ = cmd.Process.Release()
	return nil
}

func finishDesktopUpdate(_ string, _ error) {
	// Windows cannot remove the helper executable while it is running.
	// The relaunched app owns stage cleanup.
}

func showDesktopUpdateFailure(err error) {
	w32.MessageBox(0, "Close Cartquilt and its command-line tools before retrying. You can also extract a fresh copy of Cartquilt.\n\n"+err.Error(), "Update could not be applied", 0)
}

func cleanupDesktopUpdate() {
	value := os.Getenv(updateCleanupEnv)
	os.Unsetenv(updateCleanupEnv)
	name, pidText, ok := strings.Cut(value, ":")
	pid, err := strconv.ParseUint(pidText, 10, 32)
	if !ok || err != nil || pid == 0 || filepath.Base(name) != name || !strings.HasPrefix(name, updateStagePrefix) {
		return
	}
	install, err := installedWindowsDesktop()
	if err != nil {
		return
	}
	go func() {
		if waitForUpdateProcess(uint32(pid)) == nil {
			for range 10 {
				if os.RemoveAll(filepath.Join(install.root, name)) == nil {
					return
				}
				time.Sleep(200 * time.Millisecond)
			}
		}
	}()
}
