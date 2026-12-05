package main

import (
	"cartquilt/internal/project"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const desktopHost = "localhost"
const desktopOrigin = "wails://" + desktopHost

func chooseOpenProject(app *application.App, window *application.WebviewWindow) (string, error) {
	return app.Dialog.OpenFile().CanChooseFiles(true).CanChooseDirectories(true).
		SetMessage("Choose a project folder or manifest file.").
		SetButtonText("Open").AttachToWindow(window).PromptForSingleSelection()
}

func configureMenu(app *application.App, window *application.WebviewWindow, menu *application.Menu, guard *leaveGuard) {
	app.Menu.Set(menu)
}

func refreshMenu(_ *application.WebviewWindow, menu *application.Menu) { menu.Update() }
func runtimeAvailable(_ *application.App) bool                         { return true }

func nativeSelection(path string, err error) (string, error)   { return path, err }
func createSelectedProject(path string) (project.Saved, error) { return project.CreateNewFolder(path) }
