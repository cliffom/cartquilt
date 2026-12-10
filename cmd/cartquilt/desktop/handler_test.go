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
	"slices"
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
		{"GET", desktopHost, "", "", 200},
		{"POST", desktopHost, "", "1", 200},
		{"PUT", desktopHost, desktopOrigin, "1", 200},
		{"PUT", desktopHost, "", "1", 200},
		{"POST", desktopHost, "", "", 403},
		{"POST", desktopHost, "null", "1", 403},
		{"POST", desktopHost, "https://other.test", "1", 403},
		{"GET", "other.test", "", "", 403},
		{"OPTIONS", desktopHost, desktopOrigin, "1", 403},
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
		folder:      func() (string, error) { return folder, nil },
		openProject: func() (string, error) { return folder, nil },
		newProject:  func(previousPath, message string) (string, error) { return "", nil },
	}
	files := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("editor")}}
	// Use distinguishable frontend bytes so a scene reload cannot silently use the static build.
	frontend := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "vite "+r.URL.Path)
	})
	workspace := editor.NewWithFrontend(nil, files, frontend)
	guard := &leaveGuard{}
	service := ProjectDialogService{createProject: project.CreateNewFolder, workspace: workspace, dialogs: dialogs, guard: guard}
	h := desktopHandler(workspace, dialogs, guard)
	request := func(method, path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, desktopOrigin+path, strings.NewReader(body))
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
	if dest, err := service.NewProject(t.Context()); dest != nil || err != nil {
		t.Fatalf("cancel new project: %v, %v", dest, err)
	}
	folder = dir
	if path, err := service.PickFolder(); path != dir || err != nil {
		t.Fatalf("choose folder: %q, %v", path, err)
	}
	sample, err := project.CreateStarter(filepath.Join(dir, "Threadvale"))
	if err != nil {
		t.Fatal(err)
	}
	// A manifest can be selected directly regardless of its filename.
	extensionless := filepath.Join(filepath.Dir(sample.Path), "manifest")
	if err := os.Link(sample.Path, extensionless); err != nil {
		t.Fatal(err)
	}
	for _, choice := range []string{filepath.Dir(sample.Path), sample.Path, extensionless} {
		folder = choice
		path, err := service.PickProject()
		if path != choice || err != nil {
			t.Fatalf("open panel returned %q, %v", path, err)
		}
		body, _ := json.Marshal(project.OpenInput{Path: path})
		want := "/projects/threadvale/"
		if choice == extensionless {
			want = "/projects/threadvale-2/"
		}
		if got := request("POST", "/api/project-open", string(body), 200).Header().Get("Location"); got != want {
			t.Fatalf("opening %q returned %q", path, got)
		}
	}
	base := "/projects/threadvale/"
	var saved project.Saved
	if err := json.Unmarshal(request("GET", base+"api/project", "", 200).Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]string{
		"/": "vite /", base: "vite /", base + "scenes/willow-bank/": "vite /",
		"/@vite/client": "vite /@vite/client",
	} {
		if got := request("GET", path, "", 200).Body.String(); got != want {
			t.Errorf("frontend GET %s = %q, want %q", path, got, want)
		}
	}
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
	data, _ := json.Marshal(project.OpenInput{Path: sample.Path})
	reopened := request("POST", "/api/project-open", string(data), 200)
	if reopened.Header().Get("Location") != base {
		t.Fatal("reopened project lost its scope")
	}
	persisted, err := os.ReadFile(sample.Path)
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
		r := httptest.NewRequest("POST", desktopOrigin+"/desktop/drafts/"+filename, reader)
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

func TestCancelledCreationAndBusyPanels(t *testing.T) {
	dir := t.TempDir()
	ctx, cancel := context.WithCancel(t.Context())
	dialogs := &desktopDialogs{newProject: func(string, string) (string, error) { cancel(); return filepath.Join(dir, "River"), nil }}
	service := ProjectDialogService{createProject: project.CreateNewFolder, dialogs: dialogs, guard: &leaveGuard{}}
	if got, err := service.NewProject(ctx); got != nil || !errors.Is(err, context.Canceled) {
		t.Fatalf("aborted during selection: %v %v", got, err)
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatalf("cancelled creation left %v: %v", entries, err)
	}
	dialogs.panel.Lock()
	defer dialogs.panel.Unlock()
	if _, err := service.PickFolder(); !errors.Is(err, errPanelBusy) {
		t.Fatalf("busy picker: %v", err)
	}
	if _, err := service.NewProject(t.Context()); !errors.Is(err, errPanelBusy) {
		t.Fatalf("busy creation: %v", err)
	}
}

func TestNewProjectRetriesWithSameNameAndLocation(t *testing.T) {
	parent := filepath.Join(t.TempDir(), "川 Projects")
	if err := os.Mkdir(parent, 0700); err != nil {
		t.Fatal(err)
	}
	taken := filepath.Join(parent, "Taken")
	if err := os.Mkdir(taken, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(parent, "Notes")
	if err := os.WriteFile(file, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(parent, "Moon Orchard")
	calls := 0
	var progress []string
	dialogs := &desktopDialogs{newProject: func(previous, message string) (string, error) {
		calls++
		if len(progress) != (calls-1)*2 || (calls > 1 && progress[len(progress)-1] != "") {
			t.Fatalf("unexpected creation progress before chooser %d: %q", calls, progress)
		}
		switch calls {
		case 1:
			if previous != "" {
				t.Fatalf("initial destination: %q", previous)
			}
			return taken, nil
		case 2:
			if previous != taken || !strings.Contains(message, "already in use") {
				t.Fatalf("retry: %q %q", previous, message)
			}
			return file, nil
		case 3:
			if previous != file || !strings.Contains(message, "already in use") {
				t.Fatalf("file retry: %q %q", previous, message)
			}
			return path, nil
		default:
			t.Fatal("unexpected sheet")
			return "", nil
		}
	}}
	service := ProjectDialogService{
		createProject: func(path string) (project.Saved, error) {
			if len(progress) == 0 || progress[len(progress)-1] != filepath.Base(path) {
				t.Fatalf("missing creation progress before saving %q: %q", path, progress)
			}
			return project.CreateNewFolder(path)
		},
		workspace:      editor.New(nil, fstest.MapFS{}),
		dialogs:        dialogs,
		guard:          &leaveGuard{},
		notifyCreation: func(name string) { progress = append(progress, name) },
	}
	got, err := service.NewProject(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(progress, []string{"Taken", "", "Notes", "", "Moon Orchard"}) {
		t.Fatalf("creation progress: %q", progress)
	}
	saved, err := project.OpenPath(path)
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.Path != saved.Path || got.URL != "/projects/moon-orchard/" || saved.Project.Name != "Moon Orchard" || len(saved.Project.Scenes) != 0 {
		t.Fatalf("created project: %+v", got)
	}
	if data, err := os.ReadFile(file); err != nil || string(data) != "keep" {
		t.Fatalf("occupied file changed: %q %v", data, err)
	}
	if entries, err := os.ReadDir(taken); err != nil || len(entries) != 0 {
		t.Fatalf("occupied folder changed: %v %v", entries, err)
	}
}
