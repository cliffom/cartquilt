package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
)

func zipContents(t *testing.T, data []byte) map[string]string {
	t.Helper()
	r, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	entries := make(map[string]string)
	for _, f := range r.File {
		reader, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(reader)
		reader.Close()
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := entries[f.Name]; exists {
			t.Fatalf("duplicate ZIP entry %q", f.Name)
		}
		entries[f.Name] = string(body)
	}
	return entries
}

func TestSceneExportService(t *testing.T) {
	files := fstest.MapFS{}
	workspace := editor.New(nil, files)
	dir := t.TempDir()
	destination := ""
	var filename string
	dialogs := &desktopDialogs{save: func(name string) (string, error) {
		filename = name
		return destination, nil
	}}
	service := SceneExportService{workspace, files, dialogs}
	request := func(method, path, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		req.Header.Set("Origin", "http://localhost")
		req.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		workspace.ServeHTTP(response, req)
		if response.Code != 200 {
			t.Fatalf("%s %s: %s", method, path, response.Body)
		}
		return response
	}
	var slugs []string
	for index := 1; index <= 2; index++ {
		saved, err := project.CreateStarter(filepath.Join(t.TempDir(), "Threadvale"))
		if err != nil {
			t.Fatal(err)
		}
		input, _ := json.Marshal(project.OpenInput{Path: saved.Path})
		base := request("POST", "/api/project-open", string(input)).Header().Get("Location")
		slugs = append(slugs, strings.TrimSuffix(strings.TrimPrefix(base, "/projects/"), "/"))
		update := fmt.Sprintf(`{"baseRevision":%q,"blockout":{"profile":"top-down","terrain":[],"elements":[{"id":"spawn","kind":"player-spawn","label":"Start","x":%d,"y":1,"width":1,"height":1}]}}`, saved.Revision, index)
		request("PUT", base+"api/project/scenes/willow-bank/blockout", update)
	}
	if outcome, err := service.ExportScene(slugs[0], "willow-bank", "tiled"); err != nil || outcome != ExportCancelled {
		t.Fatalf("cancel: %q, %v", outcome, err)
	}
	if filename != "willow-bank-tiled.zip" {
		t.Fatalf("suggested name %q", filename)
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatal("cancel created a file")
	}

	destination = filepath.Join(dir, "scene.zip")
	for _, format := range []string{"tiled", "gbdk"} {
		var previous map[string]string
		for _, slug := range slugs {
			browser := request("GET", "/projects/"+slug+"/api/project/scenes/willow-bank/"+format, "")
			outcome, err := service.ExportScene(slug, "willow-bank", format)
			if err != nil || outcome != ExportSaved {
				t.Fatalf("export %s: %q, %v", slug, outcome, err)
			}
			data, err := os.ReadFile(destination)
			if err != nil {
				t.Fatal(err)
			}
			current := zipContents(t, data)
			if !reflect.DeepEqual(current, zipContents(t, browser.Body.Bytes())) {
				t.Fatalf("%s/%s differs from browser", slug, format)
			}
			if reflect.DeepEqual(current, previous) {
				t.Fatalf("%s used the wrong same-named project", format)
			}
			previous = current
		}
	}
	slug := slugs[0]
	var snapshot project.Snapshot
	err := json.Unmarshal(request("GET", "/projects/"+slug+"/api/project", "").Body.Bytes(), &snapshot)
	if err != nil {
		t.Fatal(err)
	}
	ids := []string{"willow-bank", "loom-yard"}
	input, _ := json.Marshal(project.TiledWorldInput{BaseRevision: snapshot.Revision, SceneIDs: ids})
	browser := request("POST", "/projects/"+slug+"/api/project/export/tiled", string(input))
	outcome, err := service.ExportWorld(slug, snapshot.Revision, ids)
	if err != nil || outcome != ExportSaved || filename != "world-tiled.zip" {
		t.Fatalf("World export: %q, %v, %q", outcome, err, filename)
	}
	archive, err := os.ReadFile(destination)
	if err != nil || !reflect.DeepEqual(zipContents(t, archive), zipContents(t, browser.Body.Bytes())) {
		t.Fatalf("native World export differs from browser: %v", err)
	}
	if _, err := service.ExportWorld(slug, "stale", ids); !errors.Is(err, project.ErrStaleRevision) {
		t.Fatalf("native World export accepted obsolete revision: %v", err)
	}

	before, err := os.ReadFile(destination)
	if err != nil {
		t.Fatal(err)
	}
	filename = ""
	for _, args := range [][3]string{{"unopened", "willow-bank", "tiled"}, {slugs[0], "deleted", "tiled"}, {slugs[0], "willow-bank", "unknown"}} {
		if _, err := service.ExportScene(args[0], args[1], args[2]); err == nil {
			t.Fatalf("accepted %v", args)
		}
	}
	dialogs.panel.Lock()
	_, err = service.ExportScene(slugs[0], "willow-bank", "tiled")
	dialogs.panel.Unlock()
	if !errors.Is(err, errPanelBusy) {
		t.Fatalf("busy dialog returned %v", err)
	}
	if filename != "" {
		t.Fatal("failed export opened a save panel")
	}
	if after, err := os.ReadFile(destination); err != nil || !bytes.Equal(after, before) {
		t.Fatal("failed export changed existing destination")
	}
}
