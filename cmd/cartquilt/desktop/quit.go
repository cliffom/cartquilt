package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// Check the active document at the instant of a quit request. A lost response
// or unresponsive webview falls back to the same explicit native confirmation.
type quitGuard struct {
	mu      sync.Mutex
	id      uint64
	answer  chan bool
	allowed bool
	eval    func(string)
	confirm func(stay, discard func())
	quit    func()
}

func (g *quitGuard) shouldQuit() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.allowed {
		return true
	}
	if g.answer != nil {
		return false
	}
	g.id++
	answer := make(chan bool, 1)
	g.answer = answer
	go g.check(g.id, answer)
	return false
}

func (g *quitGuard) check(id uint64, answer <-chan bool) {
	g.eval(fmt.Sprintf(`if (location.origin === "wails://localhost") {
		const dirty = !window.dispatchEvent(new Event("beforeunload", {cancelable:true}));
		fetch("/desktop/quit-check", {method:"POST", headers:{"Content-Type":"application/json","X-Cartquilt-Desktop":"1"}, body:JSON.stringify({id:%d,dirty})});
	}`, id))
	select {
	case dirty := <-answer:
		if !dirty {
			g.finish(true)
			return
		}
	case <-time.After(2 * time.Second):
	}
	g.confirm(func() { g.finish(false) }, func() { g.finish(true) })
}

func (g *quitGuard) finish(allow bool) {
	g.mu.Lock()
	g.answer = nil
	g.allowed = allow
	g.mu.Unlock()
	if allow {
		go g.quit()
	}
}

func (g *quitGuard) reply(w http.ResponseWriter, r *http.Request) {
	var result struct {
		ID    uint64
		Dirty *bool
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&result) != nil || result.Dirty == nil {
		http.Error(w, "Invalid quit response.", http.StatusBadRequest)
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
