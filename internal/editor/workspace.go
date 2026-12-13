package editor

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"cartquilt/internal/project"
)

var projectSlugSeparators = regexp.MustCompile(`[^a-z0-9]+`)

const (
	maxProjectSlugLength  = 64
	maxProjectRequestSize = 32 * 1024
)

func projectSlug(name string) string {
	slug := strings.Trim(projectSlugSeparators.ReplaceAllString(strings.ToLower(name), "-"), "-")
	slug = strings.TrimRight(slug[:min(len(slug), maxProjectSlugLength)], "-")
	if slug == "" {
		return "project"
	}
	return slug
}

type sessionProject struct {
	path    string
	handler http.Handler
}

type Workspace struct {
	handler  http.Handler
	web      fs.FS
	files    http.Handler
	projects sync.Map
}

func (ws *Workspace) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ws.handler.ServeHTTP(w, r)
}

// OpenProjectPath resolves only slugs registered in this editor session.
func (ws *Workspace) OpenProjectPath(slug string) (string, bool) {
	entry, ok := ws.projects.Load(slug)
	if !ok {
		return "", false
	}
	return entry.(sessionProject).path, true
}

// RegisterProject returns the session URL for a project opened by the ordinary loader.
func (ws *Workspace) RegisterProject(saved project.Saved) string {
	path := saved.Path
	entry := sessionProject{path: path, handler: projectRoutes(path, ws.files, ws.web)}
	base := projectSlug(saved.Project.Name)
	slug := base
	for suffix := 2; ; suffix++ {
		previous, exists := ws.projects.LoadOrStore(slug, entry)
		if !exists {
			break
		}
		if previous.(sessionProject).path == path {
			ws.projects.Store(slug, entry)
			break
		}
		slug = base + "-" + strconv.Itoa(suffix)
	}
	return "/projects/" + slug + "/"
}

func New(initial *project.Saved, web fs.FS) *Workspace {
	return NewWithFrontend(initial, web, http.FileServerFS(web))
}

// NewWithFrontend uses frontend for page and module requests and web for built-in artwork.
func NewWithFrontend(initial *project.Saved, web fs.FS, frontend http.Handler) *Workspace {
	mux := http.NewServeMux()
	ws := &Workspace{handler: mux, web: web, files: frontend}
	serveProject := func(w http.ResponseWriter, saved project.Saved, status int) {
		w.Header().Set("Location", ws.RegisterProject(saved))
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		json.NewEncoder(w).Encode(saved)
	}
	serveOpenedProject := func(w http.ResponseWriter, r *http.Request) {
		slug := r.PathValue("slug")
		handler, ok := ws.projects.Load(slug)
		if !ok {
			if r.URL.Path == "/projects/"+slug+"/" {
				http.StripPrefix("/projects/"+slug, frontend).ServeHTTP(w, r)
				return
			}
			http.NotFound(w, r)
			return
		}
		http.StripPrefix("/projects/"+slug, handler.(sessionProject).handler).ServeHTTP(w, r)
	}
	redirectWorkbench := func(w http.ResponseWriter, r *http.Request) {
		target := "/"
		if slug := r.PathValue("slug"); slug != "" {
			target = "/projects/" + url.PathEscape(slug) + "/"
		}
		if r.URL.Query().Has("open") {
			target += "?open"
		}
		http.Redirect(w, r, target, http.StatusTemporaryRedirect)
	}
	serveSceneEditor := func(w http.ResponseWriter, r *http.Request) {
		entry := r.Clone(r.Context())
		entry.URL.Path = "/"
		entry.URL.RawPath = ""
		frontend.ServeHTTP(w, entry)
	}
	mux.HandleFunc("GET /scenes/{scene}/{$}", serveSceneEditor)
	mux.HandleFunc("GET /projects/{slug}/scenes/{scene}/{$}", serveSceneEditor)
	mux.HandleFunc("GET /workbench.html", redirectWorkbench)
	mux.HandleFunc("GET /projects/{slug}/workbench.html", redirectWorkbench)
	mux.HandleFunc("GET /projects/{slug}/", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/connections/preview", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/connections", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/revert-actor-change", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/settings", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/playtest-routes", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/export/tiled", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes/batch", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/layout", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/scenes/{scene}/grid", serveOpenedProject)
	mux.HandleFunc("DELETE /projects/{slug}/api/artwork-imports/{pack}", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/artwork-assets/import", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/artwork-assets/{pack}/update", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes/{scene}/actions", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/scenes/{scene}/blockout", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes/{scene}/blockout-resolution", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/scenes/{scene}/blockout-resolution", serveOpenedProject)
	mux.HandleFunc("POST /projects/{slug}/api/project/scenes/{scene}/terrain-preview", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/scenes/{scene}/artwork", serveOpenedProject)
	mux.HandleFunc("PUT /projects/{slug}/api/project/scenes/{scene}/layers", serveOpenedProject)
	mux.HandleFunc("POST /api/projects", func(w http.ResponseWriter, r *http.Request) {
		var input project.CreateInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		saved, err := project.Create(input)
		if err != nil {
			status := http.StatusUnprocessableEntity
			switch {
			case errors.Is(err, project.ErrInvalidInput):
				status = http.StatusBadRequest
			case errors.Is(err, project.ErrExists):
				status = http.StatusConflict
			}
			http.Error(w, err.Error(), status)
			return
		}
		serveProject(w, saved, http.StatusCreated)
	})
	mux.HandleFunc("POST /api/project-open", func(w http.ResponseWriter, r *http.Request) {
		var input project.OpenInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		saved, err := project.Open(input)
		if err != nil {
			status := http.StatusUnprocessableEntity
			switch {
			case errors.Is(err, project.ErrInvalidInput):
				status = http.StatusBadRequest
			case errors.Is(err, os.ErrNotExist):
				status = http.StatusNotFound
			}
			http.Error(w, err.Error(), status)
			return
		}
		serveProject(w, saved, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project-folder-picker", projectFolderPicker())
	if initial == nil {
		mux.HandleFunc("GET /api/project", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusNoContent)
		})
		mux.Handle("GET /", frontend)
	} else {
		mux.Handle("/", projectRoutes(initial.Path, frontend, web))
	}
	return ws
}

func decodeLocalRequest(w http.ResponseWriter, r *http.Request, input any) bool {
	return decodeLocalRequestWithLimit(w, r, input, maxProjectRequestSize)
}

func decodeLocalRequestWithLimit(w http.ResponseWriter, r *http.Request, input any, limit int64) bool {
	if !requireLocalEditor(w, r) {
		return false
	}
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		http.Error(w, "Project requests require JSON", http.StatusUnsupportedMediaType)
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(input); err != nil || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid project request", http.StatusBadRequest)
		return false
	}
	return true
}

func requireLocalEditor(w http.ResponseWriter, r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		host = r.Host
	}
	if !strings.EqualFold(host, "localhost") && !net.ParseIP(host).IsLoopback() {
		http.Error(w, "Project requests require a loopback address", http.StatusForbidden)
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
		http.Error(w, "Project requests require the editor origin", http.StatusForbidden)
		return false
	}
	return true
}
