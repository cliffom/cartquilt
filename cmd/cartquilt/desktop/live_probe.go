//go:build livereviewtest && (darwin || windows)

package main

import (
	"bufio"
	"context"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"runtime/pprof"
	"strings"

	"cartquilt/internal/mcpserver"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed testdata/live-review.js
var liveProbe string

//go:embed testdata/rendering.js
var renderingProbe string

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
				case "dense-memory":
					var memory runtime.MemStats
					runtime.ReadMemStats(&memory)
					fmt.Printf(`CARTQUILT_MEMORY {"heapAlloc":%d,"heapInuse":%d,"heapIdle":%d,"heapReleased":%d,"totalAlloc":%d,"numGC":%d}`+"\n",
						memory.HeapAlloc, memory.HeapInuse, memory.HeapIdle, memory.HeapReleased, memory.TotalAlloc, memory.NumGC)
					continue
				case "dense-profile":
					if path := os.Getenv("CARTQUILT_TEST_HEAP_PROFILE"); path != "" {
						file, err := os.Create(path)
						if err != nil {
							fmt.Fprintln(os.Stderr, err)
						} else {
							profileErr := pprof.WriteHeapProfile(file)
							if err := errors.Join(profileErr, file.Close()); err != nil {
								fmt.Fprintln(os.Stderr, err)
							} else {
								fmt.Println("CARTQUILT_PROFILE_WRITTEN")
							}
						}
					}
					continue

				case "minimise":
					window.Minimise()
					continue
				case "native-state", "capture-workbench":
					// Request the entire native client area. Both adapters clip
					// to the actual webview bounds, independent of CSS scale.
					var image []byte
					if scanner.Text() == "capture-workbench" {
						var err error
						image, err = captureCanvas(context.Background(), window, mcpserver.DesktopBounds{Width: 8192, Height: 8192, Scale: 1})
						if err != nil {
							fmt.Fprintln(os.Stderr, err)
						}
					}
					fmt.Printf(`CARTQUILT_NATIVE {"minimised":%t,"visible":%t,"focused":%t,"image":"%s"}`+"\n", window.IsMinimised(), window.IsVisible(), window.IsFocused(), base64.StdEncoding.EncodeToString(image))
					continue
				case "foreground":
					window.UnMinimise()
					window.Show()
					window.SetAlwaysOnTop(true)
					window.Focus()
				case "narrow":
					window.SetSize(400, 650)
				case "wide":
					window.SetSize(1200, 800)
				}
				command, _ := json.Marshal(scanner.Text())
				if strings.HasPrefix(scanner.Text(), "rendering-") {
					window.ExecJS("fetch('/desktop/test-observation',{method:'POST',headers:{'X-Cartquilt-Desktop':'1'},body:JSON.stringify((" + renderingProbe + ")(" + string(command) + "))})")
				} else {
					window.ExecJS("(" + liveProbe + ")(" + string(command) + ")")
				}
			}
		}()
	})
}
