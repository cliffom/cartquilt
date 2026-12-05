//go:build webviewtest

package main

import (
	"github.com/wailsapp/wails/v3/pkg/application"
	"os"
)

// Build this test-only entry point as a normal Wails application. Go test
// binaries give main-package services a different package path and binding ID.
func main() {
	runDesktop(application.WindowsOptions{
		WebviewUserDataPath:   os.Getenv("CARTQUILT_WEBVIEW_TEST_PROFILE"),
		AdditionalBrowserArgs: []string{"--remote-debugging-port=9222", "--remote-debugging-address=127.0.0.1"},
	})
}
