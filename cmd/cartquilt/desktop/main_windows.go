package main

import (
	"path/filepath"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/w32"
)

const desktopHost = "wails.localhost"
const desktopOrigin = "http://" + desktopHost

func configureMenu(app *application.App, window *application.WebviewWindow, menu *application.Menu, guard *leaveGuard) {
	window.SetMenu(menu)
	window.RegisterKeyBinding("F5", func(application.Window) { guard.request(reloadWindow) })
	window.RegisterKeyBinding("Ctrl+F5", func(application.Window) { guard.request(forceReloadWindow) })
}

// Windows file dialogs select either folders or files on a given invocation.
func chooseOpenProject(app *application.App, window *application.WebviewWindow) (string, error) {
	var choice string
	question := app.Dialog.Question().AttachToWindow(window).SetTitle("Open Project").SetMessage("What would you like to open?")
	question.AddButton("Project folder").SetAsDefault().OnClick(func() { choice = "folder" })
	question.AddButton("Manifest file").OnClick(func() { choice = "manifest" })
	question.AddButton("Cancel").SetAsCancel()
	question.Show()
	if choice == "" {
		return "", nil
	}
	panel := app.Dialog.OpenFile().AttachToWindow(window)
	if choice == "folder" {
		panel.CanChooseFiles(false).CanChooseDirectories(true)
	} else {
		panel.AddFilter("Project manifest", "*.json")
	}
	return panel.PromptForSingleSelection()
}

func chooseNewProject(window *application.WebviewWindow, previousPath, message string) (string, error) {
	panel := application.Get().Dialog.SaveFile().AttachToWindow(window).SetFilename("New Project").SetButtonText("Create")
	if message == "" {
		message = "Choose a name for the new project folder"
	}
	panel.SetMessage(message)
	if previousPath != "" {
		panel.SetDirectory(filepath.Dir(previousPath)).SetFilename(filepath.Base(previousPath))
	}
	return panel.PromptForSingleSelection()
}

func confirmDiscard(window *application.WebviewWindow, action leaveAction) bool {
	discard := false
	label := "Discard and reload"
	if action == quitApp {
		label = "Discard and quit"
	}
	dialog := application.Get().Dialog.Question().AttachToWindow(window).SetTitle("Unsaved changes").SetMessage("Discard your unsaved changes?")
	dialog.AddButton("Keep editing").SetAsDefault().SetAsCancel()
	dialog.AddButton(label).OnClick(func() { discard = true })
	dialog.Show()
	return discard
}

func reloadWebView(window *application.WebviewWindow, _ bool, settled func()) {
	// Embedded assets are immutable. Wails implements Reload on Windows but its ForceReload is a no-op.
	done := make(chan struct{}, 1)
	unsubscribe := window.OnWindowEvent(events.Windows.WebViewNavigationCompleted, func(*application.WindowEvent) {
		select {
		case done <- struct{}{}:
		default:
		}
	})
	// The native prompt already resolved beforeunload. Consume the browser's
	// duplicate prompt for this navigation only.
	window.ExecJS(`window.addEventListener("beforeunload", event => event.stopImmediatePropagation(), {capture:true, once:true}); location.reload();`)
	<-done
	unsubscribe()
	settled()
}

// Wails builds a separate Win32 menu handle per window. Reattach it after
// changing Recents so both the visible entries and their callbacks update.
func refreshMenu(window *application.WebviewWindow, menu *application.Menu) { window.SetMenu(menu) }

func runtimeAvailable(app *application.App) bool {
	version, _ := app.Env.Info().PlatformInfo["WebView2"].(string)
	if version != "" {
		return true
	}
	w32.MessageBox(0, "Install or repair the Microsoft Edge WebView2 Evergreen Runtime (x64), then reopen Cartquilt.", "Cartquilt requires WebView2", 0)
	return false
}
