package main

import (
	"os"

	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// The packaged executable has no browser debugging endpoint. The Windows CI
// harness starts this host separately to observe WebView2 network and UI events.
// TestMain runs on the startup thread where Wails initialized COM.
func TestMain(m *testing.M) {
	profile := os.Getenv("CARTQUILT_WEBVIEW_TEST_PROFILE")
	if profile == "" {
		os.Exit(m.Run())
	}
	runDesktop(application.WindowsOptions{WebviewUserDataPath: profile, AdditionalBrowserArgs: []string{"--remote-debugging-port=9222", "--remote-debugging-address=127.0.0.1"}})
}
