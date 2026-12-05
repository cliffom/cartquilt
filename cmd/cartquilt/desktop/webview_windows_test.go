package main

import (
	"os"
	"runtime"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// The packaged executable has no browser debugging endpoint. The Windows CI
// harness starts this host separately to observe WebView2 network and UI events.
func TestWebView2Window(t *testing.T) {
	profile := os.Getenv("CARTQUILT_WEBVIEW_TEST_PROFILE")
	if profile == "" {
		t.Skip("launched by the Windows preview smoke test")
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	runDesktop(application.WindowsOptions{WebviewUserDataPath: profile, AdditionalBrowserArgs: []string{"--remote-debugging-port=9222", "--remote-debugging-address=127.0.0.1"}})
}
