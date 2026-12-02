package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"cartquilt/internal/project"
)

type desktopDialogs struct {
	folder func() (string, error)
	save   func(filename string) (string, error)
}

func desktopHandler(editor http.Handler, dialogs desktopDialogs, quitReply http.HandlerFunc) http.Handler {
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
	mux.HandleFunc("POST /desktop/starter", withPanel(func(w http.ResponseWriter, r *http.Request) {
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
	}))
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
		path, err := dialogs.save(r.PathValue("scene") + "-" + format + ".zip")
		if !selected(w, path, err) {
			return
		}
		if err := saveExport(path, result.Body.Bytes()); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	mux.HandleFunc("POST /desktop/quit-check", quitReply)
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

func saveExport(path string, data []byte) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".cartquilt-export-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.Write(data)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}
