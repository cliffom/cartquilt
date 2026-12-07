package mcpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestDesktopCaptureDiscardsImageWhenTheViewChanges(t *testing.T) {
	for _, change := range []string{"none", "project", "scene", "revision", "round trip", "draft scenes"} {
		t.Run(change, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			saved, err := project.Create(project.CreateInput{Name: "Capture", Path: filepath.Join(t.TempDir(), "capture")})
			if err != nil {
				t.Fatal(err)
			}
			live := NewLive(nil)
			handler := live.Handler(func(slug string) (string, bool) {
				switch slug {
				case "first":
					return saved.Path, true
				case "second":
					return saved.Path + ".other", true
				}
				return "", false
			})
			var pngData bytes.Buffer
			if err := png.Encode(&pngData, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
				t.Fatal(err)
			}
			captured := make(chan struct{}, 1)
			live.SetCapture(func(_ context.Context, _ DesktopBounds) ([]byte, error) {
				captured <- struct{}{}
				return pngData.Bytes(), nil
			})
			serverTransport, clientTransport := mcp.NewInMemoryTransports()
			server, err := NewWithLive(live).Connect(ctx, serverTransport, nil)
			if err != nil {
				t.Fatal(err)
			}
			defer server.Close()
			client, err := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil).Connect(ctx, clientTransport, nil)
			if err != nil {
				t.Fatal(err)
			}
			defer client.Close()
			type response struct {
				result *mcp.CallToolResult
				err    error
			}
			result := make(chan response, 1)
			go func() {
				value, err := client.CallTool(ctx, &mcp.CallToolParams{
					Name: "capture_desktop", Arguments: map[string]any{"path": saved.Path},
				})
				result <- response{value, err}
			}()

			poll := func(slug, previous string) desktopCommand {
				t.Helper()
				for {
					recorder := httptest.NewRecorder()
					handler.ServeHTTP(recorder, httptest.NewRequest("GET", "/desktop/live?"+url.Values{"slug": {slug}}.Encode(), nil))
					var body struct{ Command *desktopCommand }
					if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
						t.Fatal(err)
					}
					if cmd := body.Command; cmd != nil && cmd.ID != previous {
						if cmd.Action != "capture" {
							t.Fatalf("unexpected command %q", cmd.Action)
						}
						return *cmd
					}
					select {
					case <-ctx.Done():
						t.Fatal("waiting for capture command:", ctx.Err())
					case <-time.After(time.Millisecond):
					}
				}
			}
			ack := func(id string, reply desktopReply) {
				t.Helper()
				data, err := json.Marshal(reply)
				if err != nil {
					t.Fatal(err)
				}
				recorder := httptest.NewRecorder()
				handler.ServeHTTP(recorder, httptest.NewRequest("POST", "/desktop/live/command/"+id+"?slug=first", bytes.NewReader(data)))
				if recorder.Code != http.StatusNoContent {
					t.Fatalf("capture acknowledgement: %d %s", recorder.Code, recorder.Body)
				}
			}
			view := desktopReply{
				State:     desktopState{ProjectID: saved.Project.ID, Revision: saved.Revision, Desk: "scene", SceneID: "one", Mode: "blockout", Dirty: true, DirtySceneIDs: []string{"one"}},
				Bounds:    &DesktopBounds{Width: 200, Height: 200, Scale: 1},
				ViewToken: "original-view",
			}
			first := poll("first", "")
			ack(first.ID, view)
			select {
			case <-captured:
			case <-ctx.Done():
				t.Fatal("waiting for native capture:", ctx.Err())
			}

			switch change {
			case "scene":
				view.State.SceneID = "two"
			case "revision":
				view.State.Revision = "new-revision"
			case "round trip":
				view.ViewToken = "returned-view"
			case "draft scenes":
				view.State.DirtySceneIDs = []string{"two"}
			}
			if change == "project" {
				// Wait for verification to start and then poll from the switched window.
				poll("first", first.ID)
				recorder := httptest.NewRecorder()
				handler.ServeHTTP(recorder, httptest.NewRequest("GET", "/desktop/live?slug=second", nil))
			} else {
				second := poll("first", first.ID)
				ack(second.ID, view)
			}

			out := <-result
			if out.err != nil {
				t.Fatal(out.err)
			}
			if out.result.IsError != (change != "none") {
				t.Fatalf("unexpected capture result: %+v", out.result)
			}
			if change == "none" {
				if _, ok := out.result.Content[0].(*mcp.ImageContent); !ok {
					t.Fatalf("expected PNG content: %+v", out.result.Content)
				}
			} else {
				for _, part := range out.result.Content {
					switch part := part.(type) {
					case *mcp.ImageContent:
						t.Fatal("exposed pixels from an unverified view")
					case *mcp.TextContent:
						if !strings.Contains(part.Text, "view changed") && !strings.Contains(part.Text, "verify the desktop view") {
							t.Fatalf("unexpected capture error: %s", part.Text)
						}
					}
				}
			}
		})
	}
}
