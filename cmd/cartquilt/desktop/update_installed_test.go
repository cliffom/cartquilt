//go:build darwin || windows

package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/updater"
)

// The copied test executable stands in for an installed GUI. It runs the
// production helper entry points and writes a marker when the new install is
// launched, then exits so the smoke test needs no interaction with the editor.
func TestMain(m *testing.M) {
	updater.HandleHelperMode()
	handleDesktopUpdateHelper()
	if os.Getenv("CARTQUILT_NATIVE_UPDATE_WINDOW_TEST") == "1" {
		if err := runNativeUpdateWindowFixture(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		os.Exit(0)
	}
	exe, _ := os.Executable()
	var cli, version, result string
	if runtime.GOOS == "darwin" && filepath.Base(exe) == "Cartquilt" {
		cli = filepath.Join(filepath.Dir(exe), "../Helpers/cartquilt")
		version = filepath.Join(filepath.Dir(exe), "../Resources/update-smoke-version")
		result = filepath.Join(filepath.Dir(exe), "../../../relaunched.txt")
	}
	if runtime.GOOS == "windows" && filepath.Base(exe) == "Cartquilt.exe" {
		cli = filepath.Join(filepath.Dir(exe), "bin/cartquilt.exe")
		version = cli // The test PE has a version marker after its last section.
		result = filepath.Join(filepath.Dir(exe), "relaunched.txt")
	}
	if cli != "" {
		if data, err := os.ReadFile(version); err == nil && bytes.HasSuffix(data, []byte("update-smoke-v2")) {
			if err := exec.Command(cli, "-test.run=^$").Run(); err != nil {
				fmt.Fprintln(os.Stderr, "updated CLI:", err)
				os.Exit(1)
			}
			if err := os.WriteFile(result, []byte("update-smoke-v2"), 0o600); err != nil {
				fmt.Fprintln(os.Stderr, err)
				os.Exit(1)
			}
			os.Exit(0)
		}
	}
	os.Exit(m.Run())
}

func TestInstalledDesktopUpdate(t *testing.T) {
	if os.Getenv("CARTQUILT_RUN_UPDATE_SMOKE") != "1" {
		t.Skip("requires native application launch on a desktop runner")
	}
	root := t.TempDir()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	binary, err := os.ReadFile(exe)
	if err != nil {
		t.Fatal(err)
	}
	write := func(path string, data []byte) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	command := func(cmd string, args ...string) {
		t.Helper()
		if output, err := exec.Command(cmd, args...).CombinedOutput(); err != nil {
			t.Fatalf("%s: %v\n%s", cmd, err, output)
		}
	}
	archive := filepath.Join(root, "new.zip")
	var installed string
	project := filepath.Join(root, "project", "cartquilt.json")
	if runtime.GOOS == "darwin" {
		const relative = "Cartquilt.app/Contents/MacOS/Cartquilt"
		installed = filepath.Join(root, relative)
		newRoot := filepath.Join(root, "latest")
		info, err := os.ReadFile("Info.plist")
		if err != nil {
			t.Fatal(err)
		}
		for base, version := range map[string]string{root: "v1", newRoot: "v2"} {
			app := filepath.Join(base, "Cartquilt.app")
			write(filepath.Join(base, relative), binary)
			cli := filepath.Join(app, "Contents/Helpers/cartquilt")
			write(cli, binary)
			command("codesign", "--force", "--sign", "-", cli)
			write(filepath.Join(app, "Contents/Resources/update-smoke-version"), []byte("update-smoke-"+version))
			plist := filepath.Join(app, "Contents/Info.plist")
			write(plist, info)
			command("plutil", "-replace", "CFBundleIdentifier", "-string", "io.github.cliffom.cartquilt.update-smoke", plist)
			command("codesign", "--force", "--sign", "-", app)
		}
		command("ditto", "-c", "-k", "--keepParent", filepath.Join(newRoot, "Cartquilt.app"), archive)
	} else {
		installed = filepath.Join(root, "Cartquilt.exe")
		write(installed, binary)
		write(filepath.Join(root, "bin/cartquilt.exe"), binary)
		f, err := os.Create(archive)
		if err != nil {
			t.Fatal(err)
		}
		z := zip.NewWriter(f)
		for name, data := range map[string][]byte{
			"Cartquilt.exe": binary, "bin/cartquilt.exe": bytes.Join([][]byte{binary, []byte("update-smoke-v2")}, nil),
		} {
			entry, err := z.Create(name)
			if err == nil {
				_, err = entry.Write(data)
			}
			if err != nil {
				t.Fatal(err)
			}
		}
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	}
	write(project, []byte("saved project"))

	ctx, cancel := context.WithTimeout(t.Context(), 55*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, installed, "-test.run=^TestInstalledDesktopUpdateChild$")
	cmd.Env = append(os.Environ(), "CARTQUILT_UPDATE_SMOKE_ARCHIVE="+archive)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("installed update: %v\n%s", err, output)
	}
	for ctx.Err() == nil {
		result, err := os.ReadFile(filepath.Join(root, "relaunched.txt"))
		if err == nil && string(result) == "update-smoke-v2" {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if ctx.Err() != nil {
		log, _ := os.ReadFile(filepath.Join(os.TempDir(), fmt.Sprintf("wails-update-%d.log", cmd.Process.Pid)))
		t.Fatalf("updated installation did not relaunch\n%s", log)
	}
	if data, err := os.ReadFile(project); err != nil || string(data) != "saved project" {
		t.Fatalf("project changed: %q, %v", data, err)
	}
	if runtime.GOOS == "darwin" {
		command("codesign", "--verify", "--deep", "--strict", filepath.Join(root, "Cartquilt.app"))
	} else {
		// Give Windows time to release the helper executable before TempDir cleanup.
		time.Sleep(time.Second)
	}
}

func TestInstalledDesktopUpdateChild(t *testing.T) {
	path := os.Getenv("CARTQUILT_UPDATE_SMOKE_ARCHIVE")
	if path == "" {
		t.Skip("runs from the installed smoke-test copy")
	}
	// The feed and signature are exercised by TestSignedDesktopRelease.
	// This fixture isolates native archive staging, replacement and relaunch.
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	engine := updater.New(exitingUpdaterHost{})
	if err := engine.Init(updater.Config{
		CurrentVersion: "1.0.0",
		Providers:      []updater.Provider{installedUpdateFixture(data)},
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := engine.Check(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := engine.DownloadAndInstall(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := prepareDesktopUpdate(t.Context(), engine.DownloadedPath()); err != nil {
		t.Fatal(err)
	}
	if err := applyDesktopUpdate(engine, func() { os.Exit(0) }); err != nil {
		t.Fatal(err)
	}
}

type exitingUpdaterHost struct{ quietUpdaterHost }

func (exitingUpdaterHost) Quit() { os.Exit(0) }

type installedUpdateFixture []byte

func (installedUpdateFixture) Name() string { return "fixture" }

func (f installedUpdateFixture) Check(context.Context, updater.CheckRequest) (*updater.Release, error) {
	sum := sha256.Sum256(f)
	return &updater.Release{
		Version: "2.0.0", Artifact: updater.Artifact{Filename: "Cartquilt.update"},
		Verification: &updater.Verification{DigestAlgo: "sha256", Digest: sum[:]},
	}, nil
}

func (f installedUpdateFixture) Download(_ context.Context, _ *updater.Release, dst io.Writer, _ func(int64, int64)) error {
	_, err := dst.Write(f)
	return err
}
