package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"testing/iotest"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
)

func TestDesktopBoundary(t *testing.T) {
	for _, test := range []struct {
		method, host, origin, marker string
		want                         int
	}{
		{"GET", "localhost", "", "", 200},
		{"POST", "localhost", "", "1", 200},
		{"PUT", "localhost", "wails://localhost", "1", 200},
		{"POST", "localhost", "", "", 403},
		{"POST", "localhost", "null", "1", 403},
		{"POST", "localhost", "https://other.test", "1", 403},
		{"GET", "other.test", "", "", 403},
		{"OPTIONS", "localhost", "wails://localhost", "1", 403},
	} {
		t.Run(fmt.Sprintf("%s-%s-%s-%s", test.method, test.host, test.origin, test.marker), func(t *testing.T) {
			inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Origin") != "http://localhost" {
					t.Fatal("unexpected editor origin")
				}
			})
			h := desktopHandler(inner, &desktopDialogs{}, &leaveGuard{})
			r := httptest.NewRequest(test.method, "http://"+test.host+"/api/project", nil)
			r.Header.Set("Origin", test.origin)
			r.Header.Set("X-Cartquilt-Desktop", test.marker)
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != test.want || w.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Fatalf("response %d %v", w.Code, w.Header())
			}
		})
	}
}

func TestDesktopFileWorkflow(t *testing.T) {
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var folder string
	dialogs := &desktopDialogs{
		folder: func() (string, error) { return folder, nil },
	}
	files := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("editor")}}
	workspace := editor.New(nil, files)
	guard := &leaveGuard{}
	service := ProjectDialogService{workspace: workspace, dialogs: dialogs, guard: guard}
	h := desktopHandler(workspace, dialogs, guard)
	request := func(method, path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Cartquilt-Desktop", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s: got %d: %s", method, path, w.Code, w.Body)
		}
		return w
	}
	request("POST", "/api/project-folder-picker", "", 404)
	if path, err := service.PickFolder(); path != "" || err != nil {
		t.Fatalf("cancel folder: %q, %v", path, err)
	}
	if dest, err := service.CreateStarter(t.Context()); dest != nil || err != nil {
		t.Fatalf("cancel starter: %v, %v", dest, err)
	}
	folder = dir
	if path, err := service.PickFolder(); path != dir || err != nil {
		t.Fatalf("choose folder: %q, %v", path, err)
	}
	opened, err := service.CreateStarter(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	base := opened.URL
	if base != "/projects/threadvale/" || opened.Path != filepath.Join(dir, "Threadvale", "cartquilt.json") || opened.Name != "Threadvale" {
		t.Fatalf("starter destination: %+v", opened)
	}
	var saved project.Saved
	if err := json.Unmarshal(request("GET", base+"api/project", "", 200).Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	if _, err := service.CreateStarter(t.Context()); err == nil {
		t.Fatal("overwrote existing starter")
	}
	request("GET", base+"scenes/willow-bank/", "", 200)
	artwork := request("GET", base+"assets/willow.png", "", 200)
	if !bytes.HasPrefix(artwork.Body.Bytes(), []byte("\x89PNG")) {
		t.Fatal("missing project PNG")
	}
	scene := base + "api/project/scenes/willow-bank/"
	update := fmt.Sprintf(`{"baseRevision":%q,"blockout":{"profile":"top-down","terrain":[{"kind":"water","x":1,"y":1,"width":1,"height":1}]}}`, saved.Revision)
	request("PUT", scene+"blockout", update, 200)
	stale := request("PUT", scene+"blockout", update, 409)
	if stale.Header().Get("Cartquilt-Conflict") != "stale-revision" {
		t.Fatal("missing revision conflict")
	}
	// A new process has to reopen the stored path before using the scoped API.
	h = desktopHandler(editor.New(nil, files), dialogs, &leaveGuard{})
	request("GET", base+"api/project", "", 404)
	data, _ := json.Marshal(project.OpenInput{Path: opened.Path})
	reopened := request("POST", "/api/project-open", string(data), 200)
	if reopened.Header().Get("Location") != base {
		t.Fatal("reopened project lost its scope")
	}
	persisted, err := os.ReadFile(opened.Path)
	if err != nil || !bytes.Contains(persisted, []byte(`"water"`)) {
		t.Fatal("saved terrain missing from disk")
	}
}

func TestDetachedDraftSave(t *testing.T) {
	const name = "willow-bank-blockout-draft.json"
	const data = `{"projectId":"threadvale","sceneId":"willow-bank","blockout":{"terrain":[]},"unconfirmedArtwork":[]}`
	dir := t.TempDir()
	path := filepath.Join(dir, name)
	selectedPath := ""
	h := desktopHandler(http.NotFoundHandler(), &desktopDialogs{save: func(filename string) (string, error) {
		if filename != name {
			t.Fatalf("unexpected filename %q", filename)
		}
		return selectedPath, nil
	}}, &leaveGuard{})
	post := func(filename string, reader io.Reader) int {
		r := httptest.NewRequest("POST", "http://localhost/desktop/drafts/"+filename, reader)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Cartquilt-Desktop", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	if code := post("other.txt", strings.NewReader(data)); code != 400 {
		t.Fatalf("invalid name returned %d", code)
	}
	if code := post(name, strings.NewReader(data)); code != 204 {
		t.Fatalf("cancel returned %d", code)
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatal("cancel created a file")
	}
	selectedPath = path
	if code := post(name, strings.NewReader(data)); code != 204 {
		t.Fatalf("save returned %d", code)
	}
	if code := post(name, io.MultiReader(strings.NewReader("{"), iotest.ErrReader(io.ErrUnexpectedEOF))); code != 500 {
		t.Fatalf("interrupted save returned %d", code)
	}
	if contents, err := os.ReadFile(path); err != nil || string(contents) != data {
		t.Fatal("recovery copy lost or truncated")
	}
}

func TestCancelledStarterAndBusyPanels(t *testing.T) {
	dir := t.TempDir()
	ctx, cancel := context.WithCancel(t.Context())
	dialogs := &desktopDialogs{folder: func() (string, error) { cancel(); return dir, nil }}
	service := ProjectDialogService{dialogs: dialogs, guard: &leaveGuard{}}
	if got, err := service.CreateStarter(ctx); got != nil || !errors.Is(err, context.Canceled) {
		t.Fatalf("aborted during selection: %v %v", got, err)
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatalf("cancelled starter left %v: %v", entries, err)
	}
	dialogs.panel.Lock()
	defer dialogs.panel.Unlock()
	if _, err := service.PickFolder(); !errors.Is(err, errPanelBusy) {
		t.Fatalf("busy picker: %v", err)
	}
	if _, err := service.CreateStarter(t.Context()); !errors.Is(err, errPanelBusy) {
		t.Fatalf("busy starter: %v", err)
	}
}
