package main

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
)

var errPanelBusy = errors.New("A file dialog is already open.")

type ExportOutcome string

const (
	ExportSaved     ExportOutcome = "saved"
	ExportCancelled ExportOutcome = "cancelled"
)

type SceneExportService struct {
	workspace *editor.Workspace
	files     fs.FS
	dialogs   *desktopDialogs
}

func (s *SceneExportService) ExportScene(projectSlug, sceneID, format string) (ExportOutcome, error) {
	path, ok := s.workspace.OpenProjectPath(projectSlug)
	if !ok {
		return "", fmt.Errorf("project %q is not open", projectSlug)
	}
	if !s.dialogs.panel.TryLock() {
		return "", errPanelBusy
	}
	defer s.dialogs.panel.Unlock()

	var data []byte
	var err error
	switch format {
	case "tiled":
		data, err = project.ExportTiledScene(path, sceneID, s.files)
	case "gbdk":
		data, err = project.ExportGBDKScene(path, sceneID)
	default:
		return "", fmt.Errorf("unknown scene export format %q", format)
	}
	if err != nil {
		return "", err
	}
	return s.saveArchive(sceneID+"-"+format+".zip", data)
}

func (s *SceneExportService) ExportWorld(projectSlug, baseRevision string, sceneIDs []string) (ExportOutcome, error) {
	path, ok := s.workspace.OpenProjectPath(projectSlug)
	if !ok {
		return "", fmt.Errorf("project %q is not open", projectSlug)
	}
	if !s.dialogs.panel.TryLock() {
		return "", errPanelBusy
	}
	defer s.dialogs.panel.Unlock()
	saved, err := project.OpenPath(path)
	if err != nil {
		return "", err
	}
	data, err := project.ExportTiledWorld(saved, project.TiledWorldInput{BaseRevision: baseRevision, SceneIDs: sceneIDs}, s.files)
	if err != nil {
		return "", err
	}
	return s.saveArchive("world-tiled.zip", data)
}

func (s *SceneExportService) saveArchive(name string, data []byte) (ExportOutcome, error) {
	destination, err := s.dialogs.save(name)
	if err != nil {
		return "", fmt.Errorf("file dialog: %w", err)
	}
	if destination == "" {
		return ExportCancelled, nil
	}
	if err := saveExport(destination, bytes.NewReader(data)); err != nil {
		return "", err
	}
	return ExportSaved, nil
}
