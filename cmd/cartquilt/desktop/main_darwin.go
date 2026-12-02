package main

import (
	"log"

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
	guard := &quitGuard{
		eval: func(js string) { window.ExecJS(js) },
		quit: func() { app.Quit() },
		confirm: func(stay, discard func()) {
			dialog := app.Dialog.Question().SetTitle("Quit Cartquilt?").SetMessage("Unsaved changes or pending saves may be lost.").AttachToWindow(window)
			dialog.AddButton("Keep Editing").SetAsDefault().SetAsCancel().OnClick(stay)
			dialog.AddButton("Discard and Quit").OnClick(discard)
			dialog.Show()
		},
	}
	dialogs := desktopDialogs{
		folder: func() (string, error) {
			return app.Dialog.OpenFile().CanChooseFiles(false).CanChooseDirectories(true).AttachToWindow(window).PromptForSingleSelection()
		},
		save: func(name string) (string, error) {
			return app.Dialog.SaveFile().SetFilename(name).AddFilter("ZIP archive", "*.zip").AttachToWindow(window).PromptForSingleSelection()
		},
	}
	app = application.New(application.Options{
		Name: "Cartquilt", ShouldQuit: guard.shouldQuit,
		Assets: application.AssetOptions{Handler: desktopHandler(editor.New(nil, files), dialogs, guard.reply)},
		Mac:    application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
	})
	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "Cartquilt", Width: 1200, Height: 800, MinWidth: 390, MinHeight: 480,
		// ExecJS waits for the Wails runtime to register this document.
		JS: `if (location.origin === "wails://localhost") {
			const script = document.createElement("script");
			script.type = "module";
			script.src = "/wails/runtime.js";
			document.head.append(script);
		}`,
	})
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if !guard.shouldQuit() {
			event.Cancel()
		}
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
