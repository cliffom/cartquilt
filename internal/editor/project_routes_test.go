package editor

import (
	"bytes"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

func TestSnapshotResponse(t *testing.T) {
	dir := filepath.Join("..", "..", "examples", "threadvale")
	path := filepath.Join(dir, "project.json")
	snap, err := project.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(&project.Saved{Snapshot: snap, Path: path}, fstest.MapFS{})
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest("GET", "/api/project", nil))
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/json" {
		t.Fatal(rec.Result())
	}
	var got project.Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || got.Revision != snap.Revision || len(got.Project.Scenes) != 2 {
		t.Fatalf("unexpected response: %s", rec.Body.String())
	}
	// The browser contract test decodes the bytes emitted by the real HTTP handler.
	if path := os.Getenv("CARTQUILT_CONTRACT_OUTPUT"); path != "" {
		if err := os.WriteFile(path, rec.Body.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/assets/willow.png", 200}, {"GET", "/assets/project.json", 404}, {"POST", "/api/project", 405},
	} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
		if rec.Code != tc.status {
			t.Errorf("%s %s: got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestWorldPositionSnapshotResponse(t *testing.T) {
	const high = min(math.MaxInt, 1<<53-1)
	const low = max(math.MinInt, -(1<<53 - 1))
	saved, err := project.Create(project.CreateInput{Name: "World", Path: filepath.Join(t.TempDir(), "world")})
	if err != nil {
		t.Fatal(err)
	}
	add := project.AddSceneInput{Name: "Gate", Width: 4, Height: 4, BaseRevision: saved.Revision,
		World: &project.Point{X: high - 280, Y: low}}
	first, err := project.AddScene(saved.Path, add)
	if err != nil {
		t.Fatal(err)
	}
	duplicate := project.SceneActionInput{Action: "duplicate", BaseRevision: first.Revision}
	edge, err := project.ApplySceneAction(saved.Path, first.SceneID, duplicate)
	if err != nil || edge.Project.Scenes[1].World != (project.Point{X: high}) {
		t.Fatalf("automatic placement at the last valid coordinate: %+v, %v", edge, err)
	}

	add.BaseRevision, add.World = edge.Revision, nil
	if _, err := project.AddScene(saved.Path, add); !errors.Is(err, project.ErrInvalidInput) {
		t.Fatalf("automatic add past the boundary: %v", err)
	}
	duplicate.BaseRevision = edge.Revision
	if _, err := project.ApplySceneAction(saved.Path, first.SceneID, duplicate); !errors.Is(err, project.ErrInvalidInput) {
		t.Fatalf("duplicate past the boundary: %v", err)
	}
	reopened, err := project.Open(project.OpenInput{Path: saved.Path})
	if err != nil || reopened.Revision != edge.Revision {
		t.Fatalf("reopen after rejected writes: revision %q, want %q, error %v", reopened.Revision, edge.Revision, err)
	}
	add.World = &project.Point{X: low, Y: high}
	placed, err := project.AddScene(saved.Path, add)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	New(&reopened, fstest.MapFS{}).ServeHTTP(rec, httptest.NewRequest("GET", "/api/project", nil))
	var got project.Snapshot
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &got) != nil || got.Revision != placed.Revision {
		t.Fatalf("boundary snapshot: %d %s", rec.Code, rec.Body)
	}
	if output := os.Getenv("CARTQUILT_WORLD_CONTRACT_OUTPUT"); output != "" {
		if err := os.WriteFile(output, rec.Body.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
}

func TestBlockoutRestoreAdvancesRevisionWithoutChangingTerrain(t *testing.T) {
	saved, err := project.Create(project.CreateInput{Name: "Threadvale", Path: filepath.Join(t.TempDir(), "threadvale")})
	if err != nil {
		t.Fatal(err)
	}
	scene, err := project.AddScene(saved.Path, project.AddSceneInput{
		BaseRevision: saved.Revision, SceneID: "willow-bank", Name: "Willow Bank", Width: 20, Height: 14,
	})
	if err != nil {
		t.Fatal(err)
	}
	handler := New(&saved, fstest.MapFS{})
	put := func(input project.RestoreBlockoutInput) *httptest.ResponseRecorder {
		t.Helper()
		data, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		request := httptest.NewRequest(http.MethodPut, "http://127.0.0.1/api/project/scenes/willow-bank/blockout", bytes.NewReader(data))
		request.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, request)
		return rec
	}
	snapshot := func(rec *httptest.ResponseRecorder) project.Snapshot {
		t.Helper()
		var result project.Snapshot
		if rec.Code != http.StatusOK {
			t.Fatalf("restore status %d: %s", rec.Code, rec.Body)
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}

	layer := &project.Blockout{Profile: project.DefaultMovementProfile}
	seeded := snapshot(put(project.RestoreBlockoutInput{BaseRevision: scene.Revision, Blockout: layer}))
	legacy := snapshot(put(project.RestoreBlockoutInput{BaseRevision: seeded.Revision, Blockout: layer}))
	if legacy.Revision != seeded.Revision {
		t.Fatal("legacy restore changed an identical saved revision")
	}
	fenced := snapshot(put(project.RestoreBlockoutInput{
		BaseRevision: legacy.Revision, Blockout: layer, AdvanceRevision: true,
	}))
	if fenced.Revision == legacy.Revision || len(fenced.Project.Scenes[0].Blockout.Terrain) != 0 {
		t.Fatalf("expected only the revision to change: %+v", fenced)
	}
	delayed := put(project.RestoreBlockoutInput{
		BaseRevision: legacy.Revision, Blockout: layer, AdvanceRevision: true,
	})
	if delayed.Code != http.StatusConflict || delayed.Header().Get("Cartquilt-Conflict") != "stale-revision" {
		t.Fatalf("previous revision can still write: %d, %s", delayed.Code, delayed.Body)
	}
}

func TestArtworkRestoreRequiresLooseTileForNewCoverage(t *testing.T) {
	for _, tc := range []struct {
		name string
		flag any
	}{{"omitted", nil}, {"false", false}, {"true", true}} {
		t.Run(tc.name, func(t *testing.T) {
			saved, err := project.Create(project.CreateInput{Name: "Room", Path: filepath.Join(t.TempDir(), "room")})
			if err != nil {
				t.Fatal(err)
			}
			room, err := project.AddScene(saved.Path, project.AddSceneInput{
				BaseRevision: saved.Revision, SceneID: "hall", Name: "Hall", Width: 4, Height: 4,
			})
			if err != nil {
				t.Fatal(err)
			}
			cell := project.PaintedTile{Tile: "tile:mosaic.png", TileArea: project.TileArea{Width: 1, Height: 1}}
			input := map[string]any{
				"baseRevision": room.Revision,
				"layers":       []project.TileLayer{{ID: "ground", Name: "Ground", Tiles: []project.PaintedTile{cell}}},
			}
			if tc.flag != nil {
				input["advanceRevision"] = tc.flag
			}
			body, err := json.Marshal(input)
			if err != nil {
				t.Fatal(err)
			}
			handler := New(&saved, fstest.MapFS{})
			put := func(want int) {
				t.Helper()
				req := httptest.NewRequest(http.MethodPut, "http://127.0.0.1/api/project/scenes/hall/artwork", bytes.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, req)
				if rec.Code != want {
					t.Fatalf("restore status %d, want %d: %s", rec.Code, want, rec.Body)
				}
			}
			put(http.StatusBadRequest)
			unchanged, err := project.Load(saved.Path)
			if err != nil || unchanged.Revision != room.Revision {
				t.Fatalf("rejected restore changed revision: %s, %v", unchanged.Revision, err)
			}
			tiles := filepath.Join(filepath.Dir(saved.Path), "assets", "tiles")
			if err := os.MkdirAll(tiles, 0700); err != nil {
				t.Fatal(err)
			}
			png, err := os.ReadFile("../../web/static/starter/floor.png")
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(tiles, "mosaic.png"), png, 0600); err != nil {
				t.Fatal(err)
			}
			put(http.StatusOK)
			reopened, err := project.Load(saved.Path)
			if err != nil {
				t.Fatal(err)
			}
			layers := reopened.Project.Scenes[0].TileLayers
			if len(layers) != 1 || len(layers[0].Tiles) != 1 || layers[0].Tiles[0] != cell {
				t.Fatalf("loose tile placement after reopen: %+v", layers)
			}
		})
	}
}
