package project

import (
	"bytes"
	"os"
	"slices"
)

// ExitPreview contains the forward endpoints and, when requested, the return endpoints.
type ExitPreview struct {
	ConnectionResult
	ReturnRoute *ConnectionResult `json:"returnRoute,omitempty"`
}

func PrepareExit(path, sceneID string, input SceneActionInput) (ExitPreview, func() (string, error), error) {
	if input.Action != "exit" || input.Exit == nil {
		return ExitPreview{}, nil, ErrInvalidInput
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return ExitPreview{}, nil, err
	}
	base, err := decodeSnapshot(data)
	if err != nil {
		return ExitPreview{}, nil, err
	}
	if base.Revision != input.BaseRevision {
		return ExitPreview{}, nil, ErrStaleRevision
	}
	// Run the editor transaction once, including ID allocation and preservation of unknown fields.
	candidate, _, err := editManifestArray(base.Project, bytes.TrimSpace(data), "scenes", connectionEdit(sceneID, input))
	if err != nil {
		return ExitPreview{}, nil, err
	}
	next, err := decodeSnapshot(candidate)
	if err != nil {
		return ExitPreview{}, nil, err
	}
	source := next.Project.Scenes[sceneIndex(next.Project, sceneID)]
	index := len(source.Exits) - 1
	if input.Exit.ID != "" {
		index = slices.IndexFunc(source.Exits, func(e Exit) bool { return e.ID == input.Exit.ID })
	}
	endpoints := func(from Scene, exit Exit) ConnectionResult {
		to := next.Project.Scenes[sceneIndex(next.Project, exit.Destination.SceneID)]
		entrance := to.Entrances[slices.IndexFunc(to.Entrances, func(e Entrance) bool { return e.ID == exit.Destination.EntranceID })]
		return ConnectionResult{base.Revision, from.ID, exit, to.ID, entrance}
	}
	forward := endpoints(source, source.Exits[index])
	preview := ExitPreview{ConnectionResult: forward}
	if input.ReturnRoute != nil {
		to := next.Project.Scenes[sceneIndex(next.Project, forward.DestinationSceneID)]
		reverse := endpoints(to, to.Exits[len(to.Exits)-1])
		preview.ReturnRoute = &reverse
	}
	apply := func() (string, error) {
		result, err := writeManifest(path, base.Revision, func(string, Project, []byte) ([]byte, string, error) { return candidate, sceneID, nil })
		return result.Revision, err
	}
	return preview, apply, nil
}
