//go:build (darwin || windows) && !webviewtest && !livereviewtest

package main

import "github.com/wailsapp/wails/v3/pkg/application"

func main() { runDesktop(application.WindowsOptions{}) }
