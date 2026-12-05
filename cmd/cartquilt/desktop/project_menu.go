package main

import (
	"encoding/json"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	newProjectLabel    = "New Project…"
	openProjectLabel   = "Open Project…"
	recentProjectLabel = "Open Recent"
)

type RecentProject struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type projectFileCommand struct {
	Action string `json:"action"`
	Path   string `json:"path,omitempty"`
}

func installProjectMenu(menu *application.Menu, run func(string), refresh func()) func([]RecentProject) {
	send := func(command projectFileCommand) func(*application.Context) {
		payload, _ := json.Marshal(command)
		return func(*application.Context) {
			run(`if (location.origin === "` + desktopOrigin + `") window.dispatchEvent(new CustomEvent("cartquilt:file-project", {detail:` + string(payload) + `}))`)
		}
	}
	commands := application.NewMenu()
	commands.Add(newProjectLabel).SetAccelerator("CmdOrCtrl+n").OnClick(send(projectFileCommand{Action: "new"}))
	commands.Add(openProjectLabel).SetAccelerator("CmdOrCtrl+o").OnClick(send(projectFileCommand{Action: "open"}))
	recent := commands.AddSubmenu(recentProjectLabel)
	recent.Add("No Recent Projects").SetEnabled(false)
	commands.AddSeparator()
	menu.FindByRole(application.FileMenu).GetSubmenu().Prepend(commands)
	return func(projects []RecentProject) {
		application.InvokeSync(func() {
			recent.Clear()
			counts := map[string]int{}
			for _, p := range projects {
				counts[p.Name]++
			}
			for _, p := range projects {
				label := p.Name
				if counts[label] > 1 {
					label += " — " + p.Path
				}
				recent.Add(label).OnClick(send(projectFileCommand{Action: "recent", Path: p.Path}))
			}
			if len(projects) == 0 {
				recent.Add("No Recent Projects").SetEnabled(false)
			}
			refresh()
		})
	}
}
