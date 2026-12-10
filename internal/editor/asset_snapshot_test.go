package editor

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"cartquilt/internal/project"
	"cartquilt/internal/testutil"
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
	handler := New(&saved, fstest.MapFS{})
	get := func(t *testing.T, url string, status int) []byte {
		t.Helper()
		return snapshotTestGET(t, handler, url, status)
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
}

func TestAssetRoutesDetectTimestampPreservingRewrite(t *testing.T) {
	saved, imported := importSnapshotTestTile(t)
	asset := imported.Project.ArtworkImports[0].Assets[0]
	imageURL := "/api/artwork-assets/tile/" + strings.TrimPrefix(asset.ID, "tile:")
	handler := New(&saved, fstest.MapFS{})
	stamp := time.Unix(1600000000, 0)
	if err := os.Chtimes(saved.Path, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	before, err := os.Stat(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	first := snapshotTestGET(t, handler, imageURL, http.StatusOK)
	replacement, err := os.ReadFile("../../web/static/starter/wall.png")
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(first, replacement) {
		t.Fatal("test requires distinct PNGs")
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(replacement))
	if err := os.WriteFile(filepath.Join(filepath.Dir(saved.Path), "assets", "imports", digest+".png"), replacement, 0600); err != nil {
		t.Fatal(err)
	}
	manifest, err := os.ReadFile(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	updated := bytes.ReplaceAll(manifest, []byte(asset.Image), []byte(digest))
	if bytes.Equal(manifest, updated) {
		t.Fatal("test did not change the manifest")
	}
	if err := os.WriteFile(saved.Path, updated, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(saved.Path, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	after, err := os.Stat(saved.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !os.SameFile(before, after) || before.Size() != after.Size() || !before.ModTime().Equal(after.ModTime()) {
		t.Fatal("rewrite did not preserve identity, size, and modification time")
	}
	if got := snapshotTestGET(t, handler, imageURL, http.StatusOK); !bytes.Equal(got, replacement) {
		t.Fatal("image response still contains the previous artwork")
	}
	snapshotTestGET(t, handler, "/api/project?since="+imported.Revision, http.StatusOK)
}

func TestAssetRoutesFollowRelocatedManifest(t *testing.T) {
	saved, imported := importSnapshotTestTile(t)
	pack := imported.Project.ArtworkImports[0]
	tileURL := "/api/artwork-assets/tile/" + strings.TrimPrefix(pack.Assets[0].ID, "tile:")
	sheetURL := "/api/artwork-imports/" + pack.ID + "/sheet.png?revision=" + imported.Revision
	handler := New(&saved, fstest.MapFS{})
	oldDir := filepath.Dir(saved.Path)
	loose := filepath.Join(oldDir, "assets", "tiles")
	if err := os.MkdirAll(loose, 0700); err != nil {
		t.Fatal(err)
	}
	tile := snapshotTestGET(t, handler, tileURL, http.StatusOK)
	if err := os.WriteFile(filepath.Join(loose, "mosaic.png"), tile, 0600); err != nil {
		t.Fatal(err)
	}
	expected := map[string][]byte{}
	for _, url := range []string{tileURL, sheetURL, "/assets/willow.png", "/api/artwork-assets"} {
		expected[url] = snapshotTestGET(t, handler, url, http.StatusOK)
	}

	newDir := filepath.Join(filepath.Dir(oldDir), "relocated")
	if err := os.Rename(oldDir, newDir); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(oldDir, 0700); err != nil {
		t.Fatal(err)
	}
	testutil.Symlink(t, filepath.Join(newDir, filepath.Base(saved.Path)), saved.Path)

	for _, url := range []string{tileURL, sheetURL, "/assets/willow.png", "/api/artwork-assets"} {
		if got := snapshotTestGET(t, handler, url, http.StatusOK); !bytes.Equal(got, expected[url]) {
			t.Fatalf("%s changed after relocating the project", url)
		}
	}
}

func importSnapshotTestTile(t *testing.T) (project.Saved, project.Snapshot) {
	t.Helper()
	saved, err := project.CreateStarter(filepath.Join(t.TempDir(), "project"))
	if err != nil {
		t.Fatal(err)
	}
	png, err := os.ReadFile("../../web/static/starter/floor.png")
	if err != nil {
		t.Fatal(err)
	}
	imported, err := project.ImportArtwork(saved.Path, project.ImportArtworkInput{
		BaseRevision: saved.Revision, Kind: "tiles", PNGName: "floor.png", PNG: png,
	})
	if err != nil {
		t.Fatal(err)
	}
	return saved, imported
}

func snapshotTestGET(t *testing.T, handler http.Handler, url string, status int) []byte {
	t.Helper()
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("GET", url, nil))
	if w.Code != status {
		t.Fatalf("%s: status %d, want %d", url, w.Code, status)
	}
	return w.Body.Bytes()
}
