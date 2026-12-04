//go:build !release

package web

import (
	"io/fs"
	"os"
	"strings"
)

type editorFiles struct{ fs.FS }

func Files() (fs.FS, error) {
	return editorFiles{os.DirFS("web/dist")}, nil
}

func (files editorFiles) Open(name string) (fs.File, error) {
	// Vite serves the editable starter artwork from its public directory.
	if name == "starter" || strings.HasPrefix(name, "starter/") {
		return os.DirFS("web/static").Open(name)
	}
	return files.FS.Open(name)
}
