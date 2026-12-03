package editor

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

func TestProjectAliasesShareArtworkEditsAndExport(t *testing.T) {
	parent := t.TempDir()
	realDir := filepath.Join(parent, "Threadvale")
	saved, err := project.CreateStarter(realDir)
	if err != nil {
		t.Fatal(err)
	}
	folderAlias := filepath.Join(parent, "linked-folder")
	fileAlias := filepath.Join(parent, "linked-manifest.json")
	if err := os.Symlink(realDir, folderAlias); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(saved.Path, fileAlias); err != nil {
		t.Fatal(err)
	}
	read := func(path string) []byte {
		t.Helper()
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	backdrop := read(filepath.Join(realDir, "willow.png"))
	legacySprite := read(filepath.Join(realDir, "courier.png"))
	sprite := read("../../web/static/starter/rug.png")
	sprites := filepath.Join(realDir, "assets", "sprites")
	if err := os.MkdirAll(sprites, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(sprites, "marker.png"), sprite, 0600); err != nil {
		t.Fatal(err)
	}
	imported, err := project.ImportArtwork(fileAlias, project.ImportArtworkInput{
		BaseRevision: saved.Revision, Kind: "sprite", PNGName: "imported.png", PNG: sprite,
	})
	if err != nil {
		t.Fatal(err)
	}
	importedSprite := strings.TrimPrefix(imported.Project.ArtworkImports[0].Assets[0].ID, "sprite:")
	const scene = "willow-bank"
	place := project.SceneActionInput{Action: "artwork", BaseRevision: imported.Revision, Artwork: &project.ArtworkEdit{
		Op: "place-sprite", Sprite: "sprite:marker.png", Area: &project.TileArea{Width: 1, Height: 1},
	}}
	placed, err := project.ApplySceneAction(fileAlias, scene, place)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := project.ApplySceneAction(filepath.Join(folderAlias, filepath.Base(saved.Path)), scene, place); !errors.Is(err, project.ErrStaleRevision) {
		t.Fatalf("old revision via directory alias: %v", err)
	}

	startup, err := project.Open(project.OpenInput{Path: fileAlias})
	if err != nil {
		t.Fatal(err)
	}
	ws := New(&startup, fstest.MapFS{})
	request := func(method, path string, input any) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, "http://localhost"+path, bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		ws.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("%s %s: %d %s", method, path, w.Code, w.Body)
		}
		return w
	}
	checkArchive := func(data []byte) {
		t.Helper()
		archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			t.Fatal(err)
		}
		for name, want := range map[string][]byte{"images/background.png": backdrop, "images/asset-0.png": legacySprite, "images/asset-1.png": sprite} {
			got, err := fs.ReadFile(archive, name)
			if err != nil || !bytes.Equal(got, want) {
				t.Fatalf("exported %s differs from project image: %v", name, err)
			}
		}
	}
	checkImages := func(base string) {
		t.Helper()
		for path, want := range map[string][]byte{
			"assets/willow.png": backdrop, "assets/courier.png": legacySprite, "api/artwork-assets/sprite/marker.png": sprite,
			"api/artwork-assets/sprite/" + importedSprite: sprite,
		} {
			if got := request("GET", base+path, nil); !bytes.Equal(got.Body.Bytes(), want) {
				t.Fatalf("%s returned different image bytes", base+path)
			}
		}
		var assets []project.ArtworkAsset
		if err := json.Unmarshal(request("GET", base+"api/artwork-assets", nil).Body.Bytes(), &assets); err != nil {
			t.Fatal(err)
		}
		if !slices.ContainsFunc(assets, func(a project.ArtworkAsset) bool { return a.ID == "sprite:marker.png" }) {
			t.Fatal("missing loose sprite from library")
		}
		data := request("GET", base+"api/project/scenes/"+scene+"/tiled", nil).Body.Bytes()
		checkArchive(data)
	}
	checkImages("/")
	directExport, err := project.ExportTiledScene(fileAlias, scene, fstest.MapFS{})
	if err != nil {
		t.Fatal(err)
	}
	checkArchive(directExport)
	for _, path := range []string{realDir, folderAlias, fileAlias} {
		response := request("POST", "/api/project-open", project.OpenInput{Path: path})
		var opened project.Saved
		if err := json.Unmarshal(response.Body.Bytes(), &opened); err != nil {
			t.Fatal(err)
		}
		base := response.Header().Get("Location")
		if base != "/projects/threadvale/" || opened.Path != saved.Path || opened.Revision != placed.Revision {
			t.Fatalf("alias opened as %s, %s at revision %s", base, opened.Path, opened.Revision)
		}
		checkImages(base)
	}

	// The startup and registered routes share the revision used for the next save.
	rename := project.SceneActionInput{BaseRevision: placed.Revision, Action: "rename", Name: "River Crossing"}
	request("POST", "/projects/threadvale/api/project/scenes/"+scene+"/actions", rename)
	var latest project.Snapshot
	if err := json.Unmarshal(request("GET", "/api/project", nil).Body.Bytes(), &latest); err != nil {
		t.Fatal(err)
	}
	if latest.Revision == placed.Revision || latest.Project.Scenes[0].Name != rename.Name {
		t.Fatalf("startup route did not see the saved edit: %+v", latest)
	}
}
