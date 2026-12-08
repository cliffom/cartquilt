//go:build darwin || windows

package main

import (
	"context"
	"crypto/ed25519"
	_ "embed"
	"encoding/base64"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/github"
)

// Only versioned packages built with the release trust root can update.
var updateVersion, updatePublicKey string

//go:embed update.html
var updateHTML string

type updateView struct {
	Status  string `json:"status"`
	Message string `json:"-"`
	Version string `json:"version,omitempty"`
	Notes   string `json:"-"`
	Action  string `json:"action,omitempty"`
}

func installUpdateMenu(app *application.App, editor *application.WebviewWindow, menu *application.Menu, guard *leaveGuard) {
	label := "Help"
	if runtime.GOOS == "darwin" {
		label = "Cartquilt"
	}
	item := menu.FindByLabel(label).GetSubmenu().Add("Check for Updates…")
	key, err := base64.StdEncoding.Strict().DecodeString(updatePublicKey)
	if err != nil || len(key) != ed25519.PublicKeySize || updateVersion == "" || updatePlatform(runtime.GOOS, runtime.GOARCH) == "" {
		item.OnClick(func(*application.Context) {
			app.Dialog.Info().AttachToWindow(editor).SetTitle("Cartquilt Updates").
				SetMessage("In-app updates are available in official macOS arm64 and Windows x64 builds. Download the current stable version from Cartquilt’s GitHub Releases.").Show()
		})
		return
	}

	client := &http.Client{Timeout: 5 * time.Minute}
	githubProvider, err := github.New(github.Config{
		Repository: updateRepository, AssetMatcher: matchUpdateArchive,
		HTTPClient: client,
	})
	if err == nil {
		err = app.Updater.Init(updater.Config{
			CurrentVersion: updateVersion,
			Providers: []updater.Provider{&signedReleaseProvider{
				Provider: githubProvider, client: client, downloads: updateDownloads, key: key,
			}},
			PublicKey: key, Window: updater.WindowNone,
		})
	}
	if err != nil {
		app.Logger.Error("Configure desktop updates", "error", err)
		item.OnClick(func(*application.Context) {
			app.Dialog.Error().AttachToWindow(editor).SetTitle("Cartquilt Updates").
				SetMessage("The updater could not start. Download the current stable version from Cartquilt’s GitHub Releases.").Show()
		})
		return
	}

	var active atomic.Bool
	var sequence atomic.Uint64
	item.OnClick(func(*application.Context) {
		if !active.CompareAndSwap(false, true) {
			return
		}
		name := fmt.Sprintf("cartquilt-updates-%d", sequence.Add(1))
		go func() {
			defer active.Store(false)
			runUpdateWindow(app, editor, guard, name, prepareDesktopUpdate, func() error {
				return applyDesktopUpdate(app.Updater, app.Quit)
			})
		}()
	})
}

func runUpdateWindow(app *application.App, editor *application.WebviewWindow, guard *leaveGuard, name string, prepare func(context.Context, string) error, apply func() error) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var listeners []func()
	defer func() {
		for _, off := range listeners {
			off()
		}
	}()
	listen := func(action string) <-chan struct{} {
		request := make(chan struct{}, 1)
		off := app.Event.On("cartquilt:update:"+action+":"+name, func(e *application.CustomEvent) {
			// Only this invocation’s inline webview can request an action.
			if e.Sender == name {
				select {
				case request <- struct{}{}:
				default:
				}
			}
		})
		listeners = append(listeners, off)
		return request
	}
	ready := listen("ready")
	download := listen("download")
	restart := listen("restart")

	var applying atomic.Bool
	html := strings.Replace(updateHTML, "__UPDATE_WINDOW_NAME__", name, 1)
	window := application.InvokeSyncWithResult(func() *application.WebviewWindow {
		w := app.Window.NewWithOptions(application.WebviewWindowOptions{
			Name: name, Title: "Cartquilt Updates", HTML: html, Width: 510, Height: 420,
			MinWidth: 340, MinHeight: 330, Hidden: true, AllowSimpleEventEmit: true,
		})
		w.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
			if applying.Load() {
				e.Cancel()
			} else {
				cancel()
			}
		})
		w.Show()
		return w
	})

	offClose := app.Event.On("cartquilt:update:close:"+name, func(e *application.CustomEvent) {
		if e.Sender == name && !applying.Load() {
			window.Close()
		}
	})
	defer offClose()
	// Terminal states leave the window open until the user dismisses it.
	select {
	case <-ready:
	case <-ctx.Done():
		return
	}
	show := func(view updateView) {
		window.EmitEvent("cartquilt:update:state", view)
		emitUpdateText(window, "cartquilt:update:message", view.Message)
		emitUpdateText(window, "cartquilt:update:notes", view.Notes)
	}
	show(updateView{Status: "Checking for updates", Version: updateVersion})
	checkCtx, stopCheck := context.WithTimeout(ctx, 25*time.Second)
	release, err := app.Updater.Check(checkCtx)
	stopCheck()
	if ctx.Err() != nil {
		return
	}
	if err != nil {
		show(updateView{Status: "Couldn’t check for updates", Message: "Check your connection and try again, or visit Cartquilt’s GitHub Releases.\n\n" + err.Error()})
		<-ctx.Done()
		return
	}
	if release == nil {
		show(updateView{Status: "Cartquilt is up to date", Version: updateVersion})
		<-ctx.Done()
		return
	}

	show(updateView{Status: "Update available", Version: release.Version, Notes: release.Notes, Action: "download"})
	select {
	case <-download:
	case <-ctx.Done():
		return
	}
	show(updateView{Status: "Downloading update", Version: release.Version})
	stopProgress := app.Event.On(updater.EventDownloadProgress, func(e *application.CustomEvent) {
		window.EmitEvent("cartquilt:update:progress", e.Data)
	})
	err = app.Updater.DownloadAndInstall(ctx)
	stopProgress()
	staged := app.Updater.DownloadedPath()
	if err == nil {
		defer func() {
			if !applying.Load() {
				removeStagedUpdate(staged)
			}
		}()
		if ctx.Err() != nil {
			return
		}
		show(updateView{Status: "Preparing verified update", Version: release.Version})
		err = prepare(ctx, staged)
	}
	if ctx.Err() != nil {
		return
	}
	if err != nil {
		show(updateView{Status: "Couldn’t prepare the update", Message: "Try again from a complete, writable Cartquilt installation. If verification keeps failing, download Cartquilt from GitHub Releases.\n\n" + err.Error()})
		<-ctx.Done()
		return
	}
	view := updateView{Status: "Update ready", Version: release.Version, Action: "restart"}
	for {
		show(view)
		select {
		case <-restart:
		case <-ctx.Done():
			return
		}
		applying.Store(true)
		if ctx.Err() != nil {
			applying.Store(false)
			return
		}
		show(updateView{Status: "Waiting to restart", Version: release.Version})
		// On macOS the confirmation is a sheet attached to the editor.
		editor.Focus()
		var applyErr error
		if guard.requestUpdateRestart(func() bool {
			applyErr = apply()
			return applyErr == nil
		}) {
			return
		}
		applying.Store(false)
		window.Focus()
		view.Message = "Cartquilt is still open. Finish any pending work, then try restarting again."
		if applyErr != nil {
			view.Message = "Check that Cartquilt is in a writable location, then try again.\n\n" + applyErr.Error()
		}
	}
}

func emitUpdateText(window *application.WebviewWindow, event, value string) {
	// Wails sends events larger than 8 KiB by URL. An inline webview
	// cannot fetch that URL. With JSON escaping, 1 KiB of UTF-8 text
	// expands to at most 6 KiB. Split only at rune boundaries.
	const chunkSize = 1024
	start := 0
	for end := range value {
		if end-start >= chunkSize {
			window.EmitEvent(event, value[start:end])
			start = end
		}
	}
	if start < len(value) {
		window.EmitEvent(event, value[start:])
	}
}

func removeStagedUpdate(path string) {
	// DownloadedPath is owned and populated by the Wails staging operation.
	dir := filepath.Dir(path)
	if path != "" && filepath.IsAbs(dir) {
		_ = os.RemoveAll(dir)
	}
}
