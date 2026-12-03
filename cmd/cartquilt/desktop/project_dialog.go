package main

import (
	"context"
	"path/filepath"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
)

type ProjectDialogService struct {
	workspace *editor.Workspace
	dialogs   *desktopDialogs
	guard     *leaveGuard
}

func (s *ProjectDialogService) PickFolder() (string, error) {
	if !s.dialogs.panel.TryLock() {
		return "", errPanelBusy
	}
	defer s.dialogs.panel.Unlock()
	return s.dialogs.folder()
}

type StarterDestination struct {
	URL  string `json:"url"`
	Name string `json:"name"`
	Path string `json:"path"`
}

func (s *ProjectDialogService) CreateStarter(ctx context.Context) (*StarterDestination, error) {
	if err := s.guard.beginCreation(); err != nil {
		return nil, err
	}
	defer s.guard.endCreation()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	folder, err := s.PickFolder()
	if err != nil || folder == "" {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	saved, err := project.CreateStarter(filepath.Join(folder, "Threadvale"))
	if err != nil {
		return nil, err
	}
	return &StarterDestination{URL: s.workspace.RegisterProject(saved), Name: saved.Project.Name, Path: saved.Path}, nil
}
