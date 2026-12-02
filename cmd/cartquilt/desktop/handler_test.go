package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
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
			h := desktopHandler(inner, desktopDialogs{}, &leaveGuard{})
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
	dir := t.TempDir()
	var folder, output string
	dialogs := desktopDialogs{
		folder: func() (string, error) { return folder, nil },
		save: func(filename string) (string, error) {
			if filename != "willow-bank-tiled.zip" {
				t.Fatalf("save dialog name %q", filename)
			}
			return output, nil
		},
	}
	files := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("editor")}}
	h := desktopHandler(editor.New(nil, files), dialogs, &leaveGuard{})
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
	request("POST", "/api/project-folder-picker", "", 204)
	request("POST", "/desktop/starter", "", 204)
	folder = dir
	picker := request("POST", "/api/project-folder-picker", "", 200)
	var picked struct{ Path string }
	if err := json.Unmarshal(picker.Body.Bytes(), &picked); err != nil || picked.Path != dir {
		t.Fatalf("folder response: %s", picker.Body)
	}
	opened := request("POST", "/desktop/starter", "", 200)
	var saved project.Saved
	if err := json.Unmarshal(opened.Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	base := opened.Header().Get("Location")
	if base != "/projects/threadvale/" || saved.Path != filepath.Join(dir, "Threadvale", "project.json") {
		t.Fatalf("opened %q at %q", saved.Path, base)
	}
	request("POST", "/desktop/starter", "", 422)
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
	request("POST", scene+"tiled/save", "", 204) // Cancel the native save panel.
	output = filepath.Join(dir, "scene.zip")
	request("POST", scene+"tiled/save", "", 204)
	archive, err := zip.OpenReader(output)
	if err != nil {
		t.Fatal(err)
	}
	defer archive.Close()
	tilemap, err := archive.Open("willow-bank.tmj")
	if err != nil {
		t.Fatal(err)
	}
	defer tilemap.Close()
	contents, err := io.ReadAll(tilemap)
	if err != nil || !json.Valid(contents) {
		t.Fatal("invalid Tiled map")
	}
	// A new process has to reopen the stored path before using the scoped API.
	h = desktopHandler(editor.New(nil, files), dialogs, &leaveGuard{})
	request("GET", base+"api/project", "", 404)
	data, _ := json.Marshal(project.OpenInput{Path: saved.Path})
	reopened := request("POST", "/api/project-open", string(data), 200)
	if reopened.Header().Get("Location") != base {
		t.Fatal("reopened project lost its scope")
	}
	persisted, err := os.ReadFile(saved.Path)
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
	h := desktopHandler(http.NotFoundHandler(), desktopDialogs{save: func(filename string) (string, error) {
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
