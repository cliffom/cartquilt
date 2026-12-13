package editor

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"strings"
	"time"

	"cartquilt/internal/project"
)

const maxSceneRestoreSize = 32 * 1024 * 1024

// A terrain fill can write every cell in a 1024×1024 artwork layer. Give
// artwork drafts a separate limit that allows their tile and placement records.
const maxArtworkRestoreSize = 320 * 1024 * 1024
const maxArtworkUploadSize = 24 * 1024 * 1024

func projectRoutes(path string, files http.Handler, web fs.FS) http.Handler {
	mux := http.NewServeMux()
	var cache project.ManifestCache
	// World thumbnails, the Scene desk and polling share the validated manifest.
	readSaved := func() (project.Saved, error) { return cache.Read(path) }
	readSnapshot := func() (project.Snapshot, error) {
		saved, err := readSaved()
		return saved.Snapshot, err
	}
	mux.HandleFunc("GET /api/project", func(w http.ResponseWriter, r *http.Request) {
		snapshot, err := readSnapshot()
		if err != nil {
			http.Error(w, "Could not read the saved project.", http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Query().Get("since") == snapshot.Revision {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(project.WithActorReceipts(path, snapshot))
	})
	mux.HandleFunc("GET /api/artwork-assets", func(w http.ResponseWriter, r *http.Request) {
		saved, err := readSaved()
		if err != nil {
			http.Error(w, "Could not read the project asset library.", http.StatusUnprocessableEntity)
			return
		}
		assets, err := (project.ArtworkAssetFilter{}).List(saved)
		if err != nil {
			http.Error(w, "Could not read the project asset library.", http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(assets)
	})
	mux.HandleFunc("GET /api/artwork-imports", func(w http.ResponseWriter, _ *http.Request) {
		snapshot, err := readSnapshot()
		if err != nil {
			http.Error(w, "Could not read the artwork imports.", http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]any{"revision": snapshot.Revision, "imports": project.ArtworkImportSummaries(snapshot.Project)})
	})
	mux.HandleFunc("GET /api/artwork-imports/{pack}/sheet.png", func(w http.ResponseWriter, r *http.Request) {
		saved, err := readSaved()
		if err != nil || saved.Revision != r.URL.Query().Get("revision") {
			http.NotFound(w, r)
			return
		}
		data, err := project.ReadArtworkSheet(saved.Path, saved.Project, r.PathValue("pack"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "sheet.png", time.Time{}, bytes.NewReader(data))
	})
	mux.HandleFunc("DELETE /api/artwork-imports/{pack}", func(w http.ResponseWriter, r *http.Request) {
		if !requireLocalEditor(w, r) {
			return
		}
		snapshot, err := project.DeleteArtworkImport(path, project.DeleteArtworkImportInput{
			PackID: r.PathValue("pack"), BaseRevision: r.URL.Query().Get("revision"),
		})
		var inUse *project.ArtworkImportInUse
		if errors.As(err, &inUse) {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusConflict)
			json.NewEncoder(w).Encode(map[string]any{"code": "import_in_use", "usedBy": inUse.UsedBy})
			return
		}
		writeSceneResult(w, project.SceneResult{Snapshot: snapshot}, err, http.StatusOK)
	})
	mux.HandleFunc("GET /api/artwork-assets/{kind}/{name}", func(w http.ResponseWriter, r *http.Request) {
		kind, name := r.PathValue("kind"), r.PathValue("name")
		if project.IsImportedArtwork(kind, name) {
			saved, err := readSaved()
			if err != nil {
				http.NotFound(w, r)
				return
			}
			data, err := saved.ReadImportedArtwork(kind, name)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeContent(w, r, "artwork.png", time.Time{}, bytes.NewReader(data))
			return
		}
		file, err := project.OpenArtworkFile(path, kind, name)
		serveProjectPNG(w, r, file, err)
	})
	mux.HandleFunc("POST /api/artwork-assets/import", func(w http.ResponseWriter, r *http.Request) {
		if !requireLocalEditor(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxArtworkUploadSize)
		if err := r.ParseMultipartForm(maxArtworkUploadSize); err != nil {
			http.Error(w, "Could not read the artwork upload or it exceeds 24 MiB.", http.StatusBadRequest)
			return
		}
		defer r.MultipartForm.RemoveAll()
		input := project.ImportArtworkInput{
			BaseRevision: r.PostForm.Get("baseRevision"),
			ImportID:     r.PostForm.Get("importId"),
			Kind:         r.PostForm.Get("kind"),
		}
		file, header, err := r.FormFile("png")
		if err != nil {
			http.Error(w, "Choose a PNG to import.", http.StatusBadRequest)
			return
		}
		defer file.Close()
		input.PNGName = header.Filename
		if input.PNG, err = io.ReadAll(file); err != nil {
			http.Error(w, "Could not read the PNG.", http.StatusBadRequest)
			return
		}
		if input.Kind == "gbc-atlas" || input.Kind == "tiled" {
			manifest, header, err := r.FormFile("manifest")
			if err != nil {
				message := "Choose the matching .atlas.json file."
				if input.Kind == "tiled" {
					message = "Choose a Tiled .tsj or .tsx file."
				}
				http.Error(w, message, http.StatusBadRequest)
				return
			}
			defer manifest.Close()
			input.ManifestName = header.Filename
			if input.Manifest, err = io.ReadAll(manifest); err != nil {
				http.Error(w, "Could not read the artwork definition.", http.StatusBadRequest)
				return
			}
		}
		snapshot, err := project.ImportArtwork(path, input)
		if errors.Is(err, project.ErrInvalidInput) {
			http.Error(w, strings.TrimPrefix(err.Error(), project.ErrInvalidInput.Error()+": "), http.StatusBadRequest)
			return
		}
		writeSceneResult(w, project.SceneResult{Snapshot: snapshot}, err, http.StatusCreated)
	})
	mux.HandleFunc("POST /api/artwork-assets/{pack}/update", func(w http.ResponseWriter, r *http.Request) {
		if !requireLocalEditor(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxArtworkUploadSize)
		data, definition, err := readTilesetReplacement(r)
		if err != nil {
			http.Error(w, "Could not read the replacement PNG and optional Tiled definition within 24 MiB.", http.StatusBadRequest)
			return
		}
		review, apply, err := project.PrepareTilesetUpdate(path, r.URL.Query().Get("revision"), r.PathValue("pack"), data, definition)
		if err != nil {
			writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
			return
		}
		if r.URL.Query().Get("apply") == "true" {
			next, err := apply()
			writeSceneResult(w, project.SceneResult{Snapshot: next}, err, http.StatusOK)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(review)
	})
	mux.HandleFunc("PUT /api/project/playtest-routes", func(w http.ResponseWriter, r *http.Request) {
		var input project.SavePlaytestRouteInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		result, err := project.SavePlaytestRoute(path, input)
		writeSceneResult(w, result, err, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project/export/tiled", func(w http.ResponseWriter, r *http.Request) {
		var input project.TiledWorldInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		saved, err := project.OpenPath(path)
		if err == nil {
			var data []byte
			data, err = project.ExportTiledWorld(saved, input, web)
			if err == nil {
				writeDownload(w, "world-tiled.zip", data)
				return
			}
		}
		writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
	})
	mux.HandleFunc("GET /api/project/scenes/{scene}/tiled", sceneDownload("tiled", func(id string) ([]byte, error) {
		return project.ExportTiledScene(path, id, web)
	}))
	mux.HandleFunc("GET /api/project/scenes/{scene}/gbdk", sceneDownload("gbdk", func(id string) ([]byte, error) {
		return project.ExportGBDKScene(path, id)
	}))
	connection := func(w http.ResponseWriter, r *http.Request) {
		var input project.ConnectionInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		if r.Method == http.MethodPost {
			review, err := project.ReviewConnection(path, input)
			writeSceneResult(w, review, err, http.StatusOK)
			return
		}
		_, saved, err := project.SaveConnection(path, input)
		writeSceneResult(w, saved, err, http.StatusOK)
	}
	mux.HandleFunc("POST /api/project/connections/preview", connection)
	mux.HandleFunc("PUT /api/project/connections", connection)
	mux.HandleFunc("POST /api/project/revert-actor-change", func(w http.ResponseWriter, r *http.Request) {
		var input project.RevertActorInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		result, err := project.RevertActorChange(path, input, "Editor")
		writeSceneResult(w, result, err, http.StatusOK)
	})
	mux.HandleFunc("PUT /api/project/settings", func(w http.ResponseWriter, r *http.Request) {
		var input project.SettingsInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		result, err := project.SaveSettings(path, input)
		writeSceneResult(w, result, err, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project/scenes", func(w http.ResponseWriter, r *http.Request) {
		var input project.AddSceneInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		added, err := project.AddScene(path, input)
		writeSceneResult(w, added, err, http.StatusCreated)
	})
	mux.HandleFunc("POST /api/project/scenes/batch", func(w http.ResponseWriter, r *http.Request) {
		var input project.SceneBatchInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		result, err := project.CreateSceneBatch(path, input)
		writeSceneResult(w, result, err, http.StatusCreated)
	})
	mux.HandleFunc("POST /api/project/layout", func(w http.ResponseWriter, r *http.Request) {
		var input project.WorldLayoutInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		result, err := project.ArrangeWorld(path, input)
		writeSceneResult(w, result, err, http.StatusOK)
	})
	mux.HandleFunc("PUT /api/project/scenes/{scene}/grid", func(w http.ResponseWriter, r *http.Request) {
		var input project.GridImportInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		result, err := project.ImportGrid(path, r.PathValue("scene"), input)
		writeSceneResult(w, result, err, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project/scenes/{scene}/actions", func(w http.ResponseWriter, r *http.Request) {
		var input project.SceneActionInput
		if !decodeLocalRequest(w, r, &input) {
			return
		}
		updated, err := project.ApplySceneAction(path, r.PathValue("scene"), input)
		writeSceneResult(w, updated, err, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project/scenes/{scene}/blockout-resolution", func(w http.ResponseWriter, r *http.Request) {
		var input project.BlockoutResolutionInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize*2) {
			return
		}
		snapshot, err := readSnapshot()
		if err != nil {
			http.Error(w, "Could not read the saved project.", http.StatusUnprocessableEntity)
			return
		}
		review, err := project.CompareBlockout(snapshot, r.PathValue("scene"), input)
		if err != nil {
			writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(review)
	})
	mux.HandleFunc("PUT /api/project/scenes/{scene}/blockout-resolution", func(w http.ResponseWriter, r *http.Request) {
		var input project.BlockoutResolutionInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize*2) {
			return
		}
		updated, err := project.ResolveBlockout(path, r.PathValue("scene"), input)
		writeSceneResult(w, updated, err, http.StatusOK)
	})
	mux.HandleFunc("PUT /api/project/scenes/{scene}/blockout", func(w http.ResponseWriter, r *http.Request) {
		var input project.RestoreBlockoutInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize) {
			return
		}
		updated, err := project.RestoreBlockout(path, r.PathValue("scene"), input)
		writeSceneResult(w, updated, err, http.StatusOK)
	})
	mux.HandleFunc("POST /api/project/scenes/{scene}/terrain-preview", terrainPreviewRoute(path, readSnapshot))
	mux.HandleFunc("PUT /api/project/scenes/{scene}/artwork", func(w http.ResponseWriter, r *http.Request) {
		var input project.RestoreArtworkInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxArtworkRestoreSize) {
			return
		}
		updated, err := project.RestoreArtwork(path, r.PathValue("scene"), input)
		writeSceneResult(w, updated, err, http.StatusOK)
	})
	mux.HandleFunc("PUT /api/project/scenes/{scene}/layers", func(w http.ResponseWriter, r *http.Request) {
		var input project.SceneLayersInput
		if !decodeLocalRequestWithLimit(w, r, &input, maxSceneRestoreSize*2) {
			return
		}
		updated, err := project.RestoreSceneLayers(path, r.PathValue("scene"), input)
		writeSceneResult(w, updated, err, http.StatusOK)
	})
	mux.HandleFunc("GET /assets/{name}", func(w http.ResponseWriter, r *http.Request) {
		saved, err := readSaved()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		file, err := saved.OpenSceneImage(r.PathValue("name"))
		serveProjectPNG(w, r, file, err)
	})
	mux.Handle("GET /", files)
	return mux
}

func serveProjectPNG(w http.ResponseWriter, r *http.Request, file *os.File, err error) {
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, info.Name(), info.ModTime(), file)
}

func readTilesetReplacement(r *http.Request) ([]byte, *project.TilesetDefinition, error) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data;") {
		data, err := io.ReadAll(r.Body)
		return data, nil, err
	}
	if err := r.ParseMultipartForm(maxArtworkUploadSize); err != nil {
		return nil, nil, err
	}
	defer r.MultipartForm.RemoveAll()
	png, _, err := r.FormFile("png")
	if err != nil {
		return nil, nil, err
	}
	defer png.Close()
	manifest, header, err := r.FormFile("manifest")
	if err != nil {
		return nil, nil, err
	}
	defer manifest.Close()
	definition, err := io.ReadAll(manifest)
	if err != nil {
		return nil, nil, err
	}
	data, err := io.ReadAll(png)
	return data, &project.TilesetDefinition{Name: header.Filename, Data: definition}, err
}

func sceneDownload(format string, export func(string) ([]byte, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("scene")
		data, err := export(id)
		if err != nil {
			writeSceneResult(w, project.SceneResult{}, err, http.StatusOK)
			return
		}
		writeDownload(w, id+"-"+format+".zip", data)
	}
}

func writeDownload(w http.ResponseWriter, filename string, data []byte) {
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", "attachment; filename="+filename)
	w.Header().Set("Cache-Control", "no-store")
	w.Write(data)
}

func writeSceneResult(w http.ResponseWriter, updated project.SceneResult, err error, success int) {
	if err != nil {
		status := http.StatusUnprocessableEntity
		switch {
		case errors.Is(err, project.ErrInvalidInput):
			status = http.StatusBadRequest
		case errors.Is(err, project.ErrSceneNotFound):
			status = http.StatusNotFound
		case errors.Is(err, project.ErrProjectBusy):
			status = http.StatusConflict
		case errors.Is(err, project.ErrActorBatchChanged):
			status = http.StatusConflict
			w.Header().Set("Cartquilt-Conflict", "actor-batch-changed")
		case errors.Is(err, project.ErrActorRemovalChanged):
			status = http.StatusConflict
			w.Header().Set("Cartquilt-Conflict", "actor-removal-changed")
		case errors.Is(err, project.ErrStaleRevision):
			status = http.StatusConflict
			err = errors.New("The project changed on disk. Refresh the scene list before trying again.")
			w.Header().Set("Cartquilt-Conflict", "stale-revision")
		}
		http.Error(w, err.Error(), status)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(success)
	json.NewEncoder(w).Encode(updated)
}
