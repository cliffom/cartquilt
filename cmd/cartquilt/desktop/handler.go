package main

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
)

var draftFilename = regexp.MustCompile(`^[a-z][a-z0-9-]*-(blockout|scene)-draft\.json$`)

type desktopDialogs struct {
	panel       sync.Mutex
	folder      func() (string, error)
	openProject func() (string, error)
	newProject  func(previousPath, message string) (string, error)
	save        func(filename string) (string, error)
}

func desktopHandler(editor http.Handler, dialogs *desktopDialogs, guard *leaveGuard) http.Handler {
	mux := http.NewServeMux()
	// The browser picker launches its own dialog outside the desktop panel lock.
	mux.HandleFunc("POST /api/project-folder-picker", http.NotFound)
	mux.HandleFunc("POST /api/projects", guard.protectCreation(editor.ServeHTTP))
	mux.HandleFunc("POST /desktop/drafts/{filename}", func(w http.ResponseWriter, r *http.Request) {
		if !dialogs.panel.TryLock() {
			http.Error(w, errPanelBusy.Error(), http.StatusConflict)
			return
		}
		defer dialogs.panel.Unlock()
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
	})
	mux.HandleFunc("POST /desktop/leave-check", guard.reply)
	mux.Handle("/", editor)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// WKWebView omits Origin on same-origin custom-scheme requests. The app
		// sends a non-simple header; cross-origin preflights receive no grant.
		origin := r.Header.Get("Origin")
		if r.Host != desktopHost || (origin != "" && origin != desktopOrigin) ||
			(r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Cartquilt-Desktop") != "1") || r.Method == http.MethodOptions {
			http.Error(w, "Cartquilt desktop origin required.", http.StatusForbidden)
			return
		}
		req := r.Clone(r.Context())
		// The browser adapter expects its canonical loopback origin.
		req.Host = "localhost"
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

func (d *desktopDialogs) saveToFile(w http.ResponseWriter, name string, data io.Reader) {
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
