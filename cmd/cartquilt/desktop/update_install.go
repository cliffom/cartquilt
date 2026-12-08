//go:build darwin || windows

package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gofrs/flock"
)

const updateHelperEnv = "CARTQUILT_UPDATE_HELPER"
const updateStagePrefix = "wails-update-"

var (
	errUpdateInProgress = errors.New("another Cartquilt process is applying an update to this installation")
	errUpdateSuperseded = errors.New("the installed Cartquilt executable has changed; open the installed app and check for updates again")
)

type desktopUpdateInstall struct {
	exe   string
	root  string
	lock  string
	files []updateFile
}

type updateFile struct {
	staged string
	target string
}

type updateRollbackError struct{ error }

// Capture the running executable on startup. A process left open across an
// update must not install a release based on its superseded version.
func runningDesktopImage() os.FileInfo {
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	return captureDesktopImage(exe)
}

func captureDesktopImage(path string) os.FileInfo {
	image, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer image.Close()
	// On Windows, File.Stat captures the file ID from the open handle.
	// os.Stat may defer resolving the ID until a later comparison.
	info, _ := image.Stat()
	return info
}

func startDesktopUpdate(install desktopUpdateInstall, running os.FileInfo, stage string, quit func()) error {
	current, err := os.Open(install.exe)
	if err != nil {
		return err
	}
	defer current.Close()
	info, err := current.Stat()
	if err != nil {
		return err
	}
	if running == nil || !os.SameFile(running, info) {
		return errUpdateSuperseded
	}
	image, err := updateImageDigest(current)
	if err != nil {
		return err
	}
	if _, err := current.Seek(0, io.SeekStart); err != nil {
		return err
	}

	ready := filepath.Join(stage, "handoff")
	// A failed handoff can be retried while the downloaded update stays staged.
	if err := os.Remove(ready); err != nil && !os.IsNotExist(err) {
		return err
	}
	args := []string{install.exe, stage, strconv.Itoa(os.Getpid()), image}
	cmd, err := desktopUpdateCommand(install, stage, current, args)
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()

	timeout := time.NewTimer(10 * time.Second)
	defer timeout.Stop()
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	for {
		// The helper publishes the complete response by rename.
		if reply, err := os.ReadFile(ready); err == nil {
			if len(reply) == 0 {
				quit()
				return nil
			}
			<-exited
			return errors.New(string(reply))
		}
		select {
		case err := <-exited:
			if reply, readErr := os.ReadFile(ready); readErr == nil && len(reply) > 0 {
				return errors.New(string(reply))
			}
			return fmt.Errorf("update helper exited before accepting the update: %v", err)
		case <-timeout.C:
			_ = cmd.Process.Kill()
			<-exited
			return errors.New("the update helper did not respond; try restarting Cartquilt")
		case <-tick.C:
		}
	}
}

func handleDesktopUpdateHelper() {
	if os.Getenv(updateHelperEnv) != "1" {
		cleanupDesktopUpdate()
		return
	}
	os.Unsetenv(updateHelperEnv)
	if len(os.Args) != 5 {
		os.Exit(2)
	}
	exe, stage := os.Args[1], os.Args[2]
	pid, err := strconv.ParseUint(os.Args[3], 10, 32)
	install, installErr := desktopInstallForExecutable(exe)
	if err != nil || pid == 0 || installErr != nil || !filepath.IsAbs(stage) ||
		filepath.Dir(stage) != install.root || !strings.HasPrefix(filepath.Base(stage), updateStagePrefix) ||
		!isDesktopUpdateHelper(install, stage) {
		os.Exit(2)
	}

	accepted := false
	err = withDesktopUpdateLock(install, os.Args[4], func() error {
		if err := writeUpdateHandoff(stage, ""); err != nil {
			return err
		}
		accepted = true
		if err := waitForUpdateProcess(uint32(pid)); err != nil {
			return fmt.Errorf("wait for Cartquilt to exit: %w", err)
		}

		launch := func() error { return launchDesktopUpdate(install, stage) }
		err := replaceDesktopUpdate(install, stage, os.Rename, launch)
		if err != nil {
			var rollback *updateRollbackError
			if !errors.As(err, &rollback) {
				err = errors.Join(err, launch())
			}
		}
		finishDesktopUpdate(stage, err)
		return err
	})
	if err != nil {
		if accepted {
			showDesktopUpdateFailure(err)
		} else {
			_ = writeUpdateHandoff(stage, err.Error())
		}
		os.Exit(1)
	}
	os.Exit(0)
}

func writeUpdateHandoff(stage, message string) error {
	tmp := filepath.Join(stage, "handoff.tmp")
	if err := os.WriteFile(tmp, []byte(message), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(stage, "handoff"))
}

func withDesktopUpdateLock(install desktopUpdateInstall, expected string, apply func() error) error {
	// Keep the lock file in place after unlocking so another process can
	// never acquire a different lock for the same installation.
	lock := flock.New(install.lock)
	held, err := lock.TryLock()
	defer lock.Close()
	if err != nil {
		return fmt.Errorf("lock the Cartquilt installation: %w", err)
	}
	if !held {
		return errUpdateInProgress
	}
	image, err := os.Open(install.exe)
	if err != nil {
		return err
	}
	digest, err := updateImageDigest(image)
	image.Close()
	if err != nil {
		return err
	}
	if digest != expected {
		return errUpdateSuperseded
	}
	return apply()
}

func updateImageDigest(image io.Reader) (string, error) {
	h := sha256.New()
	if _, err := io.Copy(h, image); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", h.Sum(nil)), nil
}

func replaceDesktopUpdate(install desktopUpdateInstall, stage string, rename func(string, string) error, launch func() error) (err error) {
	backup := filepath.Join(stage, "backup")
	if err := os.Mkdir(backup, 0o700); err != nil {
		return err
	}
	// The GUI is the first file in the install order. Move it away before
	// changing its companions and bring it back only after they are ready.
	backedUp := 0
	firstInstalled := len(install.files)
	defer func() {
		if err == nil {
			return
		}
		for _, file := range install.files[firstInstalled:] {
			if moveErr := rename(filepath.Join(install.root, file.target), filepath.Join(stage, "unpacked", file.staged)); moveErr != nil {
				err = &updateRollbackError{errors.Join(err, fmt.Errorf("move updated %s aside: %w", file.target, moveErr))}
				return
			}
		}
		for _, file := range slices.Backward(install.files[:backedUp]) {
			if restoreErr := rename(filepath.Join(backup, file.target), filepath.Join(install.root, file.target)); restoreErr != nil {
				err = &updateRollbackError{errors.Join(err, fmt.Errorf("restore %s from %s: %w", file.target, backup, restoreErr))}
				return
			}
		}
	}()
	for _, file := range install.files {
		saved := filepath.Join(backup, file.target)
		if err := os.MkdirAll(filepath.Dir(saved), 0o700); err != nil {
			return err
		}
		if err := rename(filepath.Join(install.root, file.target), saved); err != nil {
			return err
		}
		backedUp++
	}
	for idx, file := range slices.Backward(install.files) {
		target := filepath.Join(install.root, file.target)
		if err := rename(filepath.Join(stage, "unpacked", file.staged), target); err != nil {
			return err
		}
		firstInstalled = idx
	}
	return launch()
}

func newUpdateCommand(path string, args []string) *exec.Cmd {
	cmd := exec.Command(path, args...)
	cmd.Env = append(os.Environ(), updateHelperEnv+"=1")
	return cmd
}
