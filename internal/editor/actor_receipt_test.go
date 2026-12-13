package editor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"cartquilt/internal/project"
	"testing/fstest"
)

func TestActorReceiptSnapshotResponse(t *testing.T) {
	root := t.TempDir()
	for _, key := range []string{"HOME", "LocalAppData", "XDG_CACHE_HOME"} {
		t.Setenv(key, root)
	}
	saved, err := project.Create(project.CreateInput{Name: "Actors", Path: filepath.Join(root, "actors")})
	if err != nil {
		t.Fatal(err)
	}
	room, err := project.AddScene(saved.Path, project.AddSceneInput{Name: "Gate", Width: 8, Height: 8, BaseRevision: saved.Revision})
	if err != nil {
		t.Fatal(err)
	}
	actor := project.Actor{ID: "courier", Name: "Courier", Sprite: "starter:courier", Width: 12, Height: 16}
	result, err := project.ApplyAgentSceneAction(saved.Path, room.SceneID, project.SceneActionInput{BaseRevision: room.Revision, Action: "artwork", Artwork: &project.ArtworkEdit{Op: "edit-actors", ActorChanges: []project.ActorChange{{Op: "insert", ActorID: actor.ID, Actor: &actor}}}}, false)
	if err != nil || len(result.ActorReceipts) != 1 {
		t.Fatalf("missing receipt: %v", err)
	}
	handler := New(&saved, fstest.MapFS{})
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/project", nil))
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(result.ActorReceipts[0].ID)) || bytes.Contains(rec.Body.Bytes(), []byte("Inverse")) {
		t.Fatalf("unexpected snapshot %s", rec.Body)
	}
	if dest := os.Getenv("CARTQUILT_RECEIPT_OUTPUT"); dest != "" {
		if err := os.WriteFile(dest, rec.Body.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	input := project.RevertActorInput{SceneID: room.SceneID, ReceiptID: result.ActorReceipts[0].ID, BaseRevision: room.Revision}
	post := func() *httptest.ResponseRecorder {
		data, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1/api/project/revert-actor-change", bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res
	}
	if res := post(); res.Code != http.StatusConflict || res.Header().Get("Cartquilt-Conflict") != "stale-revision" {
		t.Fatalf("stale request: %d %s", res.Code, res.Body)
	}
	input.BaseRevision = result.Revision
	for _, retry := range []bool{false, true} {
		res := post()
		var got project.SceneResult
		if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &got) != nil || got.ActorHistoryReplayed != retry || len(got.Project.Scenes[0].Actors) != 0 || len(got.ActorReceipts) != 2 || got.ActorReceipts[0].Origin != "Editor" {
			t.Fatalf("reverse: %d %s", res.Code, res.Body)
		}
	}
}
