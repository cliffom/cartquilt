package editor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

func TestBlockoutComparisonSnapshotResponse(t *testing.T) {
	saved, err := project.Create(project.CreateInput{Name: "Threadvale", Path: filepath.Join(t.TempDir(), "threadvale")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := project.AddScene(saved.Path, project.AddSceneInput{BaseRevision: saved.Revision, Name: "Bank", SceneID: "bank", Width: 20, Height: 14})
	if err != nil {
		t.Fatal(err)
	}
	handler := New(&saved, fstest.MapFS{})
	layer := func(kind string, width int) *project.Blockout {
		return &project.Blockout{Profile: "top-down", Terrain: []project.BlockoutRegion{{Kind: kind, TileArea: project.TileArea{Point: project.Point{X: 4, Y: 1}, Width: width, Height: 1}}}}
	}
	latest, err := project.RestoreBlockout(saved.Path, "bank", project.RestoreBlockoutInput{BaseRevision: room.Revision, Blockout: layer("water", 5)})
	if err != nil {
		t.Fatal(err)
	}
	input := project.BlockoutResolutionInput{BaseRevision: latest.Revision, ProjectID: latest.Project.ID, Width: 20, Height: 14, Baseline: &project.Blockout{Profile: "top-down"}, Draft: layer("blocked", 4)}
	request := func(method string) *httptest.ResponseRecorder {
		t.Helper()
		data, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, "http://127.0.0.1/api/project/scenes/bank/blockout-resolution", bytes.NewReader(data))
		r.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, r)
		return rec
	}
	review := request("POST")
	if review.Code != http.StatusOK {
		t.Fatalf("review: %d %s", review.Code, review.Body)
	}
	if path := os.Getenv("CARTQUILT_BLOCKOUT_CONTRACT_OUTPUT"); path != "" {
		if err := os.WriteFile(path, review.Body.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if rec := request("PUT"); rec.Code != http.StatusBadRequest {
		t.Fatalf("missing choices: %d %s", rec.Code, rec.Body)
	}
	for x := 4; x <= 7; x++ {
		input.Choices = append(input.Choices, project.BlockoutChoice{Point: project.Point{X: x, Y: 1}, Side: "draft"})
	}
	if rec := request("PUT"); rec.Code != http.StatusOK {
		t.Fatalf("save: %d %s", rec.Code, rec.Body)
	}
	if rec := request("PUT"); rec.Code != http.StatusConflict || rec.Header().Get("Cartquilt-Conflict") != "stale-revision" {
		t.Fatalf("repeat: %d %s", rec.Code, rec.Body)
	}
}
