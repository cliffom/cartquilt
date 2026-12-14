package mcpserver

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"runtime"
	"sync/atomic"
	"testing"
	"time"
)

func TestLiveReviewGuardAndRetry(t *testing.T) {
	for _, kind := range []string{"Blockout", "Terrain"} {
		t.Run(kind, func(t *testing.T) { testReviewGuardAndRetry(t, kind, "clean") })
	}
}
func TestIndependentReviewGuardAndRetry(t *testing.T) {
	testReviewGuardAndRetry(t, "Blockout", "independent")
}
func testReviewGuardAndRetry(t *testing.T, kind, state string) {
	const path = "/isolated/project.json"
	l := NewLive(nil)
	handler := l.Handler(func(slug string) (string, bool) { return path, slug == "room" })
	var writes atomic.Int32
	stage := func() string {
		return l.preview(path, kind, "initial", nil, func() (string, error) { writes.Add(1); return "committed", nil })
	}
	post := func(id, action string) int {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("POST", "/desktop/live/room/"+id+"/"+action, nil))
		return w.Code
	}
	first := stage()
	if post(first, "accept") != 409 {
		t.Fatal("accepted before display")
	}
	current := stage()
	if post(first, "seen") != 409 || post(current, "accept") != 409 {
		t.Fatal("delayed acknowledgement transferred")
	}
	if post(current, "seen") != 204 {
		t.Fatal("acknowledgement failed")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	start := func(id string) (string, <-chan error) {
		t.Helper()
		done := make(chan error, 1)
		go func() { _, err := l.review(ctx, path, id, "accept"); done <- err }()
		for ctx.Err() == nil {
			l.mu.Lock()
			w := l.projects[path].WriteID
			l.mu.Unlock()
			if w != "" {
				return w, done
			}
			runtime.Gosched()
		}
		t.Fatal("no desktop check requested")
		return "", nil
	}
	w, done := start(current)
	post(w, "write?state=independent&displayed=")
	if err := <-done; err == nil || writes.Load() != 0 {
		t.Fatal("draft exception bypassed display")
	}
	if kind == "Terrain" {
		w, done = start(current)
		post(w, "write?state=independent&displayed="+current)
		if !errors.Is(<-done, errProposalChanged) || writes.Load() != 0 {
			t.Fatal("draft exception authorized Terrain")
		}
	}
	w, done = start(current)
	post(w, "write?state=clean&displayed=")
	if !errors.Is(<-done, errNotDisplayed) || writes.Load() != 0 {
		t.Fatal("prior acknowledgement authorized incomplete scope")
	}
	w, done = start(current)
	post(w, "write?state=clean&displayed="+first)
	if !errors.Is(<-done, errNotDisplayed) || writes.Load() != 0 {
		t.Fatal("accepted a hidden candidate")
	}
	w, done = start(current)
	if post(current, "dismiss") != 200 {
		t.Fatal("dismissal failed")
	}
	post(w, "write?state=clean&displayed="+current)
	if !errors.Is(<-done, errProposalChanged) || writes.Load() != 0 {
		t.Fatal("accepted a dismissed candidate")
	}
	next := stage()
	if post(next, "seen") != 204 {
		t.Fatal("new candidate not acknowledged")
	}
	w, done = start(next)
	if post(next, "accept") != 409 {
		t.Fatal("competing acceptance was not rejected")
	}
	post(w, "write?state="+state+"&displayed="+next)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	// Lose the first reply, then deliver another decision before retrying.
	if post(stage(), "dismiss") != 200 {
		t.Fatal("failed to dismiss subsequent preview")
	}
	// A later dismissal must not hide the accepted review from the next poll.
	poll := httptest.NewRecorder()
	handler.ServeHTTP(poll, httptest.NewRequest("GET", "/desktop/live?slug=room&presented="+next, nil))
	var session struct {
		ReviewDecision *decisionResult `json:"reviewDecision"`
		Project        liveProject     `json:"project"`
	}
	if err := json.Unmarshal(poll.Body.Bytes(), &session); err != nil {
		t.Fatal(err)
	}
	if session.ReviewDecision == nil || *session.ReviewDecision != (decisionResult{next, "accept", "committed"}) || session.Project.Last == nil || session.Project.Last.Decision != "dismiss" {
		t.Fatalf("missing exact decision after rapid review: %s", poll.Body)
	}
	receipt, err := l.review(ctx, path, next, "accept")
	if err != nil || receipt != (decisionResult{next, "accept", "committed"}) || writes.Load() != 1 || post(next, "dismiss") != 409 {
		t.Fatalf("retry %v, %v; %d commits", receipt, err, writes.Load())
	}
}
