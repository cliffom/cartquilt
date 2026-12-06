//go:build livereviewtest && (darwin || windows)

package main

import (
	"bufio"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed testdata/live-review.js
var liveProbe string

// Only the native test host accepts these fixed UI gestures over its stdin.
func main() {
	runDesktop(application.WindowsOptions{}, func(window *application.WebviewWindow, routes *http.ServeMux) {
		routes.HandleFunc("POST /desktop/test-observation", func(w http.ResponseWriter, r *http.Request) {
			data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8192))
			if err != nil || !json.Valid(data) {
				http.Error(w, "invalid observation", 400)
				return
			}
			fmt.Println("CARTQUILT_TEST " + string(data))
			w.WriteHeader(204)
		})
		go func() {
			scanner := bufio.NewScanner(os.Stdin)
			for scanner.Scan() {
				switch scanner.Text() {
				case "foreground":
					window.Show()
					window.SetAlwaysOnTop(true)
					window.Focus()
				case "narrow":
					window.SetSize(400, 650)
				case "wide":
					window.SetSize(1200, 800)
				}
				command, _ := json.Marshal(scanner.Text())
				window.ExecJS("(" + liveProbe + ")(" + string(command) + ")")
			}
		}()
	})
}
