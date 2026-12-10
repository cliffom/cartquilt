package main

import (
	"context"
	"errors"
	"path/filepath"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
	"github.com/wailsapp/wails/v3/pkg/application"
)

const projectCreationEvent = "cartquilt:project-creation"

func init() {
	application.RegisterEvent[string](projectCreationEvent)
}

type ProjectDialogService struct {
	createProject    func(string) (project.Saved, error)
	workspace        *editor.Workspace
	dialogs          *desktopDialogs
	guard            *leaveGuard
	updateRecentMenu func([]RecentProject)
	notifyCreation   func(string)
}

func (s *ProjectDialogService) SetRecentProjects(projects []RecentProject) {
	s.updateRecentMenu(projects)
}

func (s *ProjectDialogService) PickFolder() (string, error) {
	return s.pick(s.dialogs.folder)
}

func (s *ProjectDialogService) PickProject() (string, error) {
	return s.pick(s.dialogs.openProject)
}

func (s *ProjectDialogService) pick(choose func() (string, error)) (string, error) {
	if !s.dialogs.panel.TryLock() {
		return "", errPanelBusy
	}
	defer s.dialogs.panel.Unlock()
	return choose()
}

type ProjectDestination struct {
	URL  string `json:"url"`
	Name string `json:"name"`
	Path string `json:"path"`
}

func (s *ProjectDialogService) NewProject(ctx context.Context) (*ProjectDestination, error) {
	if err := s.guard.beginCreation(); err != nil {
		return nil, err
	}
	defer s.guard.endCreation()
	if !s.dialogs.panel.TryLock() {
		return nil, errPanelBusy
	}
	defer s.dialogs.panel.Unlock()
	var previousPath, message string
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		path, err := s.dialogs.newProject(previousPath, message)
		if err != nil || path == "" {
			return nil, err
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if s.notifyCreation != nil {
			s.notifyCreation(filepath.Base(path))
		}
		saved, err := s.createProject(path)
		if errors.Is(err, project.ErrExists) {
			if s.notifyCreation != nil {
				// The chooser is about to reopen so the user can pick a different destination.
				s.notifyCreation("")
			}
			previousPath, message = path, err.Error()
			continue
		}
		if err != nil {
			return nil, err
		}
		return &ProjectDestination{URL: s.workspace.RegisterProject(saved), Name: saved.Project.Name, Path: saved.Path}, nil
	}
}
