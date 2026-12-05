//go:build darwin || windows

package main

import (
	"log"
	"path/filepath"

	"cartquilt/internal/editor"
	"cartquilt/web"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

func runDesktop(windows application.WindowsOptions) {
	files, err := web.Files()
	if err != nil {
		log.Fatal(err)
	}
	var app *application.App
	var window *application.WebviewWindow
	guard := &leaveGuard{
		eval:    func(js string) { window.ExecJS(js) },
		quit:    func() { app.Quit() },
		reload:  func(force bool, settled func()) { reloadWebView(window, force, settled) },
		confirm: func(action leaveAction) bool { return confirmDiscard(window, action) },
	}
	dialogs := &desktopDialogs{
		folder: func() (string, error) {
			return nativeSelection(app.Dialog.OpenFile().CanChooseFiles(false).CanChooseDirectories(true).AttachToWindow(window).PromptForSingleSelection())
		},
		openProject: func() (string, error) {
			return chooseOpenProject(app, window)
		},
		newProject: func(previousPath, message string) (string, error) {
			return chooseNewProject(window, previousPath, message)
		},
		save: func(name string) (string, error) {
			panel := app.Dialog.SaveFile().SetFilename(name).AttachToWindow(window)
			if filepath.Ext(name) == ".json" {
				panel.AddFilter("JSON draft", "*.json")
			} else {
				panel.AddFilter("ZIP archive", "*.zip")
			}
			return nativeSelection(panel.PromptForSingleSelection())
		},
	}
	workspace := editor.NewWithFrontend(nil, files, application.AssetFileServerFS(files))
	projects := &ProjectDialogService{createProject: createSelectedProject, workspace: workspace, dialogs: dialogs, guard: guard}
	app = application.New(application.Options{
		Windows: windows, Name: "Cartquilt", ShouldQuit: func() bool { return guard.request(quitApp) },
		Assets: application.AssetOptions{Handler: desktopHandler(workspace, dialogs, guard)},
		Services: []application.Service{
			application.NewService(&SceneExportService{workspace: workspace, files: files, dialogs: dialogs}),
			application.NewService(projects),
		},
		Mac: application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
	})
	if !runtimeAvailable(app) {
		return
	}
	var mac application.MacWindow
	mac.WebviewPreferences.TabFocusesLinks.Set(true)
	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		// Keep the private origin even when Wails proxies frontend requests to Vite.
		URL: desktopOrigin + "/",
		Mac: mac, Title: "Cartquilt", Width: 1200, Height: 800, MinWidth: 390, MinHeight: 480,
		// ExecJS waits for the Wails runtime to register this document.
		JS: `if (location.origin === "` + desktopOrigin + `") {
			const script = document.createElement("script");
			script.type = "module";
			script.src = "/wails/runtime.js";
			document.head.append(script);
		}`,
	})
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if !guard.request(quitApp) {
			event.Cancel()
		}
	})
	installSceneListMenu(app, window)
	menu := application.DefaultApplicationMenu()
	projects.updateRecentMenu = installProjectMenu(menu, window.ExecJS, func() { refreshMenu(window, menu) })
	menu.FindByRole(application.Reload).OnClick(func(*application.Context) { guard.request(reloadWindow) })
	menu.FindByRole(application.ForceReload).OnClick(func(*application.Context) { guard.request(forceReloadWindow) })
	configureMenu(app, window, menu, guard)
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
