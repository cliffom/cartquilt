package editor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

func TestAssetRoutesShareSnapshotAndRevalidate(t *testing.T) {
	saved, err := project.CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	png, err := os.ReadFile("../../web/static/starter/floor.png")
	if err != nil {
		t.Fatal(err)
	}
	importPNG := func(revision string) project.Snapshot {
		t.Helper()
		next, err := project.ImportArtwork(saved.Path, project.ImportArtworkInput{
			BaseRevision: revision, Kind: "tiles", PNGName: "floor.png", PNG: png,
		})
		if err != nil {
			t.Fatal(err)
		}
		return next
	}
	imported := importPNG(saved.Revision)
	pack := imported.Project.ArtworkImports[0]
	asset := pack.Assets[0]
	imageURL := "/api/artwork-assets/tile/" + strings.TrimPrefix(asset.ID, "tile:")
	var loads atomic.Int32
	web := fstest.MapFS{}
	handler := projectRoutes(saved.Path, http.FileServerFS(web), web, func(path string) (project.Snapshot, error) {
		loads.Add(1)
		return project.Load(path)
	})
	get := func(t *testing.T, path string, status int) []byte {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != status {
			t.Fatalf("%s: status %d, want %d", path, w.Code, status)
		}
		return w.Body.Bytes()
	}
	// Simulate a cold World thumbnail burst without a previously primed snapshot.
	t.Run("concurrent reads", func(t *testing.T) {
		for range 32 {
			t.Run("tile", func(t *testing.T) {
				t.Parallel()
				if !bytes.Equal(get(t, imageURL, 200), png) {
					t.Fatal("wrong tile bytes")
				}
			})
		}
		t.Run("catalog", func(t *testing.T) {
			t.Parallel()
			get(t, "/api/artwork-assets", 200)
		})
		t.Run("backdrop", func(t *testing.T) {
			t.Parallel()
			get(t, "/assets/willow.png", 200)
		})
		t.Run("revision poll", func(t *testing.T) {
			t.Parallel()
			get(t, "/api/project?since="+imported.Revision, 204)
		})
	})
	if loads.Load() != 1 {
		t.Fatalf("manifest read %d times for one revision", loads.Load())
	}

	// Do not cache PNG bytes or bypass the content check even while the manifest
	// is unchanged.
	blob := filepath.Join(filepath.Dir(saved.Path), "assets", "imports", asset.Image+".png")
	original, err := os.ReadFile(blob)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(blob, append(bytes.Clone(original), 0), 0600); err != nil {
		t.Fatal(err)
	}
	get(t, imageURL, 404)
	if err := os.WriteFile(blob, original, 0600); err != nil {
		t.Fatal(err)
	}
	get(t, imageURL, 200)
	if loads.Load() != 1 {
		t.Fatal("changing only a blob reloaded the manifest")
	}

	// An external/headless write atomically replaces the manifest; the image
	// route must reject an ID removed from the current catalog immediately.
	removed, err := project.DeleteArtworkImport(saved.Path, project.DeleteArtworkImportInput{
		PackID: pack.ID, BaseRevision: imported.Revision,
	})
	if err != nil {
		t.Fatal(err)
	}
	get(t, imageURL, 404)
	get(t, "/api/project?since="+removed.Revision, 204)
	var assetList []project.ArtworkAsset
	if err := json.Unmarshal(get(t, "/api/artwork-assets", 200), &assetList); err != nil {
		t.Fatal(err)
	}
	for _, a := range assetList {
		if a.ID == asset.ID {
			t.Fatal("catalog still shows the removed ID")
		}
	}
	if loads.Load() != 2 {
		t.Fatalf("manifest read %d times after an atomic replacement", loads.Load())
	}
}
