package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"

	"cartquilt/internal/project"
)

var draftFilename = regexp.MustCompile(`^[a-z][a-z0-9-]*-(blockout|scene)-draft\.json$`)

type desktopDialogs struct {
	folder func() (string, error)
	save   func(filename string) (string, error)
}

func desktopHandler(editor http.Handler, dialogs desktopDialogs, guard *leaveGuard) http.Handler {
	mux := http.NewServeMux()
	var panel sync.Mutex
	withPanel := func(action func(http.ResponseWriter, *http.Request)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !panel.TryLock() {
				http.Error(w, "A file dialog is already open.", http.StatusConflict)
				return
			}
			defer panel.Unlock()
			action(w, r)
		}
	}
	mux.HandleFunc("POST /api/project-folder-picker", withPanel(func(w http.ResponseWriter, r *http.Request) {
		path, err := dialogs.folder()
		if !selected(w, path, err) {
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"path": path})
	}))
	mux.HandleFunc("POST /api/projects", guard.protectCreation(editor.ServeHTTP))
	mux.HandleFunc("POST /desktop/starter", withPanel(guard.protectCreation(func(w http.ResponseWriter, r *http.Request) {
		folder, err := dialogs.folder()
		if !selected(w, folder, err) {
			return
		}
		if r.Context().Err() != nil {
			return
		}
		saved, err := project.CreateStarter(filepath.Join(folder, "Threadvale"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusUnprocessableEntity)
			return
		}
		// Register the new path using the same project-open route and Location header as Recents.
		data, _ := json.Marshal(project.OpenInput{Path: saved.Path})
		open, _ := http.NewRequestWithContext(r.Context(), http.MethodPost, "http://localhost/api/project-open", bytes.NewReader(data))
		open.Header.Set("Content-Type", "application/json")
		editor.ServeHTTP(w, open)
	})))
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes/{scene}/{format}/save", withPanel(func(w http.ResponseWriter, r *http.Request) {
		format := r.PathValue("format")
		if format != "tiled" && format != "gbdk" {
			http.NotFound(w, r)
			return
		}
		get := r.Clone(r.Context())
		get.Method = http.MethodGet
		get.URL.Path = strings.TrimSuffix(get.URL.Path, "/save")
		get.URL.RawPath = ""
		result := httptest.NewRecorder()
		editor.ServeHTTP(result, get)
		if result.Code != http.StatusOK {
			http.Error(w, result.Body.String(), result.Code)
			return
		}
		if result.Header().Get("Content-Type") != "application/zip" {
			http.Error(w, "Scene export unavailable.", http.StatusUnprocessableEntity)
			return
		}
		dialogs.saveToFile(w, r.PathValue("scene")+"-"+format+".zip", result.Body)
	}))
	mux.HandleFunc("POST /desktop/drafts/{filename}", withPanel(func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("filename")
		if !draftFilename.MatchString(name) {
			http.Error(w, "Invalid draft filename.", http.StatusBadRequest)
			return
		}
		if r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "Expected a JSON draft.", http.StatusUnsupportedMediaType)
			return
		}
		// A detached scene can have unconfirmed layers in addition to its current
		// layers. Stream the full recovery document to the user-selected file.
		dialogs.saveToFile(w, name, r.Body)
	}))
	mux.HandleFunc("POST /desktop/leave-check", guard.reply)
	mux.Handle("/", editor)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// WKWebView omits Origin on same-origin custom-scheme requests. The app
		// sends a non-simple header; cross-origin preflights receive no grant.
		origin := r.Header.Get("Origin")
		if r.Host != "localhost" || (origin != "" && origin != "wails://localhost") ||
			(r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Cartquilt-Desktop") != "1") || r.Method == http.MethodOptions {
			http.Error(w, "Cartquilt desktop origin required.", http.StatusForbidden)
			return
		}
		req := r.Clone(r.Context())
		// The browser adapter expects its canonical loopback origin.
		req.Header.Set("Origin", "http://localhost")
		mux.ServeHTTP(w, req)
	})
}

func selected(w http.ResponseWriter, path string, err error) bool {
	if err != nil {
		http.Error(w, fmt.Sprintf("File dialog: %v", err), http.StatusInternalServerError)
		return false
	}
	if path == "" {
		w.WriteHeader(http.StatusNoContent)
		return false
	}
	return true
}

func (d desktopDialogs) saveToFile(w http.ResponseWriter, name string, data io.Reader) {
	path, err := d.save(name)
	if !selected(w, path, err) {
		return
	}
	if err := saveExport(path, data); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func saveExport(path string, data io.Reader) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".cartquilt-export-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = io.Copy(file, data)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}
