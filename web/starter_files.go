package web

import (
	"embed"
	"io/fs"
)

// Keep built-in export artwork available when an installed MCP process starts outside the checkout.
//
//go:embed static/starter/*.png
var starterFiles embed.FS

func StarterFiles() (fs.FS, error) { return fs.Sub(starterFiles, "static") }
