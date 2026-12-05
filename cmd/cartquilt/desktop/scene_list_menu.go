package main

import (
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type SceneListAction string

const (
	OpenScene   SceneListAction = "Open scene"
	RenameScene SceneListAction = "Rename scene"
	MoveScene   SceneListAction = "Move on map"
	DeleteScene SceneListAction = "Delete scene"
)

type SceneListChoice struct {
	Action     SceneListAction `json:"action"`
	Invocation string          `json:"invocation"`
}

const sceneListChoiceEvent = "cartquilt:scene-list-choice"

func init() {
	application.RegisterEvent[SceneListChoice](sceneListChoiceEvent)
}

func installSceneListMenu(app *application.App, window *application.WebviewWindow) {
	menu := app.ContextMenu.New()
	for _, action := range []SceneListAction{OpenScene, RenameScene, MoveScene, DeleteScene} {
		menu.Add(string(action)).OnClick(func(ctx *application.Context) {
			window.EmitEvent(sceneListChoiceEvent, SceneListChoice{Action: action, Invocation: strings.TrimSpace(ctx.ContextMenuData())})
		})
	}
	app.ContextMenu.Add("scene-list", menu)
}
