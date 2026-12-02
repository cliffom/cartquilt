package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Run check synchronously so assertions cover the entire requested operation.
func TestGuardedWindowActions(t *testing.T) {
	for _, action := range []leaveAction{quitApp, reloadWindow, forceReloadWindow} {
		for _, tc := range []struct {
			name                    string
			dirty, discard, perform bool
		}{
			{"clean", false, false, true}, {"keep", true, false, false}, {"discard", true, true, true},
		} {
			t.Run(fmt.Sprintf("%d/%s", action, tc.name), func(t *testing.T) {
				answer := make(chan bool, 1)
				g := &leaveGuard{id: 2, answer: answer}
				checked, prompted, performed := false, false, false
				g.eval = func(string) {
					checked = true
					// Repeated clicks and stale replies must not replace this decision.
					if g.request(quitApp) {
						t.Fatal("another quit went through")
					}
					for _, reply := range []string{`{"id":1,"dirty":false}`, fmt.Sprintf(`{"id":2,"dirty":%t}`, tc.dirty)} {
						w := httptest.NewRecorder()
						g.reply(w, httptest.NewRequest("POST", "/desktop/leave-check", strings.NewReader(reply)))
						if w.Code != 204 {
							t.Fatalf("reply returned %d", w.Code)
						}
					}
				}
				g.confirm = func(got leaveAction) bool {
					prompted = true
					if got != action {
						t.Fatal("wrong confirmation")
					}
					return tc.discard
				}
				g.perform = func(got leaveAction) {
					performed = true
					if got != action {
						t.Fatal("wrong native action")
					}
					if got == quitApp && !g.request(quitApp) {
						t.Fatal("confirmed quit vetoed")
					}
				}
				g.check(action, 2, answer)
				if !checked || prompted != tc.dirty || performed != tc.perform || g.answer != nil || g.quitting != (tc.perform && action == quitApp) {
					t.Fatalf("checked=%v, prompted=%v, performed=%v, quitting=%v", checked, prompted, performed, g.quitting)
				}
			})
		}
	}
}

func TestProjectCreationBlocksWindowActions(t *testing.T) {
	for _, path := range []string{"/api/projects", "/desktop/starter"} {
		t.Run(path, func(t *testing.T) {
			entered, release := make(chan struct{}), make(chan struct{})
			block := func() { close(entered); <-release }
			inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { block(); w.WriteHeader(201) })
			g := &leaveGuard{}
			h := desktopHandler(inner, desktopDialogs{folder: func() (string, error) { block(); return "", nil }}, g)
			send := func() int {
				r := httptest.NewRequest("POST", "http://localhost"+path, nil)
				r.Header.Set("X-Cartquilt-Desktop", "1")
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				return w.Code
			}
			done := make(chan int, 1)
			go func() { done <- send() }()
			select {
			case <-entered:
			case <-time.After(time.Second):
				t.Fatal("request did not enter creation")
			}
			for _, action := range []leaveAction{quitApp, reloadWindow, forceReloadWindow} {
				if g.request(action) || g.answer != nil {
					t.Fatal("window action started during creation")
				}
			}
			close(release)
			if code := <-done; code != 201 && code != 204 {
				t.Fatalf("creation returned %d", code)
			}
			// A quit that wins the race must also exclude later create requests.
			perform := make(chan leaveAction, 1)
			g.eval = func(string) {
				g.reply(httptest.NewRecorder(), httptest.NewRequest("POST", "/desktop/leave-check", strings.NewReader(`{"id":1,"dirty":false}`)))
			}
			g.perform = func(a leaveAction) { perform <- a }
			if g.request(quitApp) {
				t.Fatal("quit skipped its check")
			}
			select {
			case a := <-perform:
				if a != quitApp {
					t.Fatal("wrong action")
				}
			case <-time.After(time.Second):
				t.Fatal("quit still blocked after creation")
			}
			if code := send(); code != 409 {
				t.Fatalf("creation during quit returned %d", code)
			}
		})
	}
}
