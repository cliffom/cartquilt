package main

import (
	"log"
	"path/filepath"

	"cartquilt/internal/editor"
	"cartquilt/web"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

func main() {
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
			return app.Dialog.OpenFile().CanChooseFiles(false).CanChooseDirectories(true).AttachToWindow(window).PromptForSingleSelection()
		},
		openProject: func() (string, error) {
			return app.Dialog.OpenFile().CanChooseFiles(true).CanChooseDirectories(true).
				AddFilter("Cartquilt project", "*.json").SetMessage("Choose a project folder or JSON file.").
				SetButtonText("Open").AttachToWindow(window).PromptForSingleSelection()
		},
		newProject: func(previousPath, message string) (string, error) {
			panel := app.Dialog.SaveFile().SetFilename("Untitled Project").SetMessage(message).
				SetButtonText("Create").CanCreateDirectories(true).AttachToWindow(window)
			if previousPath != "" {
				panel.SetDirectory(filepath.Dir(previousPath)).SetFilename(filepath.Base(previousPath))
			}
			return panel.PromptForSingleSelection()
		},
		save: func(name string) (string, error) {
			panel := app.Dialog.SaveFile().SetFilename(name).AttachToWindow(window)
			if filepath.Ext(name) == ".json" {
				panel.AddFilter("JSON draft", "*.json")
			} else {
				panel.AddFilter("ZIP archive", "*.zip")
			}
			return panel.PromptForSingleSelection()
		},
	}
	workspace := editor.New(nil, files)
	app = application.New(application.Options{
		Name: "Cartquilt", ShouldQuit: func() bool { return guard.request(quitApp) },
		Assets: application.AssetOptions{Handler: desktopHandler(workspace, dialogs, guard)},
		Services: []application.Service{
			application.NewService(&SceneExportService{workspace: workspace, files: files, dialogs: dialogs}),
			application.NewService(&ProjectDialogService{workspace: workspace, dialogs: dialogs, guard: guard}),
		},
		Mac: application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
	})
	var mac application.MacWindow
	mac.WebviewPreferences.TabFocusesLinks.Set(true)
	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Mac: mac, Title: "Cartquilt", Width: 1200, Height: 800, MinWidth: 390, MinHeight: 480,
		// ExecJS waits for the Wails runtime to register this document.
		JS: `if (location.origin === "wails://localhost") {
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
	menu := application.DefaultApplicationMenu()
	menu.FindByRole(application.Reload).OnClick(func(*application.Context) { guard.request(reloadWindow) })
	menu.FindByRole(application.ForceReload).OnClick(func(*application.Context) { guard.request(forceReloadWindow) })
	app.Menu.Set(menu)
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
