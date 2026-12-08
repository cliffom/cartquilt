package main

import (
	_ "embed"
	"fmt"
	"path/filepath"
	"time"

	"cartquilt/internal/project"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/w32"
)

const desktopHost = "wails.localhost"
const desktopOrigin = "http://" + desktopHost

// Wails uses PNG bitmaps for the native Windows menu's icon column.
var (
	//go:embed menu-icons/new.png
	newProjectIcon []byte
	//go:embed menu-icons/open.png
	openProjectIcon []byte
	//go:embed menu-icons/recent.png
	recentProjectIcon []byte
	//go:embed menu-icons/quit.png
	quitIcon []byte
)

func configureMenu(app *application.App, window *application.WebviewWindow, menu *application.Menu, guard *leaveGuard) {
	file := menu.FindByRole(application.FileMenu).GetSubmenu()
	file.FindByLabel(newProjectLabel).SetBitmap(newProjectIcon)
	file.FindByLabel(openProjectLabel).SetBitmap(openProjectIcon)
	file.FindByLabel(recentProjectLabel).SetBitmap(recentProjectIcon)
	file.FindByRole(application.Quit).SetBitmap(quitIcon)

	// Physical shortcuts go to the focused editor. Menu clicks use the same
	// bubbling shortcut, falling back to the focused text field's native history.
	bindHistory := func(role application.Role, key, command string) {
		item := menu.FindByRole(role)
		item.RemoveAccelerator()
		item.OnClick(func(*application.Context) {
			window.ExecJS(fmt.Sprintf(`if (location.origin === "%s" && document.activeElement) {
 const shortcut = new KeyboardEvent("keydown", {key:%q,ctrlKey:true,bubbles:true,cancelable:true});
 if (document.activeElement.dispatchEvent(shortcut)) document.execCommand(%q);
}`, desktopOrigin, key, command))
		})
	}
	bindHistory(application.Undo, "z", "undo")
	bindHistory(application.Redo, "y", "redo")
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
		panel.AddFilter("Project manifest", "*.json").AddFilter("All files", "*.*")
	}
	return nativeSelection(panel.PromptForSingleSelection())
}

func chooseNewProject(window *application.WebviewWindow, previousPath, message string) (string, error) {
	title := "Create or select an empty folder for your new project"
	panel := application.Get().Dialog.OpenFile().CanChooseFiles(false).CanChooseDirectories(true).AttachToWindow(window)
	if previousPath != "" {
		title = message
		panel.SetDirectory(filepath.Dir(previousPath))
	}
	return nativeSelection(panel.SetTitle(title).PromptForSingleSelection())
}

func createSelectedProject(path string) (project.Saved, error) {
	return project.CreateInEmptyFolder(path)
}

// Wails v3.1 exposes the Windows common file dialog cancellation error
// from an internal package, without an exported sentinel.
func nativeSelection(path string, err error) (string, error) {
	if err != nil && err.Error() == "cancelled by user" {
		return "", nil
	}
	return path, err
}

func confirmDiscard(window *application.WebviewWindow, action leaveAction) bool {
	discard := false
	label := "Discard and reload"
	switch action {
	case quitApp:
		label = "Discard and quit"
	case restartForUpdate:
		label = "Discard and restart"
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
	deadline := time.Now().Add(5 * time.Second)
	window.ExecJS(fmt.Sprintf(`if (Date.now() < %d) {window.addEventListener("beforeunload", event => event.stopImmediatePropagation(), {capture:true, once:true}); location.reload();}`, deadline.UnixMilli()))
	select {
	case <-done:
	case <-time.After(time.Until(deadline) + 5*time.Second):
	}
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
