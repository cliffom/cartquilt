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
	file, err := files.FS.Open(name)
	if os.IsNotExist(err) && strings.HasPrefix(name, "starter/") {
		return os.DirFS("web/static").Open(name)
	}
	return file, err
}
