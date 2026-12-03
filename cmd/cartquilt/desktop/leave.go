package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"
)

type leaveAction int

const (
	quitApp leaveAction = iota
	reloadWindow
	forceReloadWindow
)

// Check the active document before quitting or replacing it. A lost response
// or unresponsive webview falls back to the same explicit native confirmation.
type leaveGuard struct {
	mu       sync.Mutex
	id       uint64
	answer   chan bool
	quitting bool
	creating int
	eval     func(string)
	confirm  func(leaveAction) bool
	quit     func()
	reload   func(force bool, settled func())
}

// Native menu callbacks return immediately so the webview can answer on the main thread.
func (g *leaveGuard) request(action leaveAction) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.quitting {
		return action == quitApp
	}
	if g.answer != nil || g.creating > 0 {
		return false
	}
	g.id++
	answer := make(chan bool, 1)
	g.answer = answer
	go g.check(action, g.id, answer)
	return false
}

func (g *leaveGuard) check(action leaveAction, id uint64, answer <-chan bool) {
	g.eval(fmt.Sprintf(`if (location.origin === "wails://localhost") {
		const dirty = !window.dispatchEvent(new Event("beforeunload", {cancelable:true}));
		fetch("/desktop/leave-check", {method:"POST", headers:{"Content-Type":"application/json","X-Cartquilt-Desktop":"1"}, body:JSON.stringify({id:%d,dirty})});
	}`, id))
	select {
	case dirty := <-answer:
		if !dirty {
			g.finish(action, id, true)
			return
		}
	case <-time.After(2 * time.Second):
	}
	g.finish(action, id, g.confirm(action))
}

func (g *leaveGuard) finish(action leaveAction, id uint64, allow bool) {
	if allow && action != quitApp {
		// WebKit starts navigation asynchronously. The outgoing picker can
		// still submit requests until the reload or its replacement commits or fails.
		g.reload(action == forceReloadWindow, func() {
			g.mu.Lock()
			defer g.mu.Unlock()
			if g.id == id {
				g.answer = nil
			}
		})
		return
	}
	g.mu.Lock()
	g.answer = nil
	g.quitting = allow
	g.mu.Unlock()
	if allow {
		g.quit()
	}
}

func (g *leaveGuard) reply(w http.ResponseWriter, r *http.Request) {
	var result struct {
		ID    uint64
		Dirty *bool
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&result) != nil || result.Dirty == nil {
		http.Error(w, "Invalid document response.", http.StatusBadRequest)
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.answer != nil && result.ID == g.id {
		select {
		case g.answer <- *result.Dirty:
		default:
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

// Creation and the decision to leave must not overlap: a quit between mkdir
// and manifest publication would leave a destination that cannot be retried.
func (g *leaveGuard) beginCreation() error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.quitting || g.answer != nil {
		return errWindowAction
	}
	g.creating++
	return nil
}

var errWindowAction = errors.New("Wait for the current window action before creating a project.")

func (g *leaveGuard) endCreation() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.creating--
}

func (g *leaveGuard) protectCreation(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := g.beginCreation(); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		defer g.endCreation()
		next(w, r)
	}
}
