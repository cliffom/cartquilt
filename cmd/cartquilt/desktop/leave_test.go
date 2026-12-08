package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"cartquilt/internal/editor"
	"cartquilt/internal/project"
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
				perform := func(got leaveAction) {
					performed = true
					if got != action {
						t.Fatal("wrong native action")
					}
					if got == quitApp && !g.request(quitApp) {
						t.Fatal("confirmed quit vetoed")
					}
				}
				g.quit = func() { perform(quitApp) }
				g.reload = func(force bool, settled func()) {
					if force {
						perform(forceReloadWindow)
					} else {
						perform(reloadWindow)
					}
					settled()
				}
				g.check(action, 2, answer, nil)
				if !checked || prompted != tc.dirty || performed != tc.perform || g.answer != nil || g.quitting != (tc.perform && action == quitApp) {
					t.Fatalf("checked=%v, prompted=%v, performed=%v, quitting=%v", checked, prompted, performed, g.quitting)
				}
			})
		}
	}
}

func TestProjectCreationBlocksWindowActions(t *testing.T) {
	for _, operation := range []string{"http", "native"} {
		t.Run(operation, func(t *testing.T) {
			entered, release := make(chan struct{}), make(chan struct{})
			block := func() { close(entered); <-release }
			inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { block(); w.WriteHeader(201) })
			g := &leaveGuard{}
			dialogs := &desktopDialogs{newProject: func(string, string) (string, error) { block(); return "", nil }}
			h := desktopHandler(inner, dialogs, g)
			service := ProjectDialogService{createProject: project.CreateNewFolder, dialogs: dialogs, guard: g}
			send := func() error {
				if operation == "native" {
					_, err := service.NewProject(t.Context())
					return err
				}
				r := httptest.NewRequest("POST", desktopOrigin+"/api/projects", nil)
				r.Header.Set("X-Cartquilt-Desktop", "1")
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				switch w.Code {
				case 201:
					return nil
				case 409:
					return errWindowAction
				default:
					return fmt.Errorf("creation returned %d", w.Code)
				}
			}
			done := make(chan error, 1)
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
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			// A quit that wins the race must also exclude later create requests.
			perform := make(chan leaveAction, 1)
			g.eval = func(string) {
				g.reply(httptest.NewRecorder(), httptest.NewRequest("POST", "/desktop/leave-check", strings.NewReader(`{"id":1,"dirty":false}`)))
			}
			g.quit = func() { perform <- quitApp }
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
			if err := send(); !errors.Is(err, errWindowAction) {
				t.Fatalf("creation during quit: %v", err)
			}
		})
	}
}

func TestProjectCreationDuringPendingReload(t *testing.T) {
	for _, action := range []leaveAction{reloadWindow, forceReloadWindow} {
		t.Run(fmt.Sprint(action), func(t *testing.T) {
			parent := t.TempDir()
			var settled func()
			pickerCalls := 0
			guard := &leaveGuard{reload: func(force bool, done func()) {
				if force != (action == forceReloadWindow) {
					t.Fatal("wrong reload mode")
				}
				settled = done // WebKit returns before it commits or cancels the navigation.
			}}
			dialogs := &desktopDialogs{newProject: func(string, string) (string, error) {
				pickerCalls++
				return filepath.Join(parent, "Harbor"), nil
			}}
			workspace := editor.New(nil, fstest.MapFS{})
			handler := desktopHandler(workspace, dialogs, guard)
			service := ProjectDialogService{createProject: project.CreateNewFolder, workspace: workspace, dialogs: dialogs, guard: guard}
			post := func(path, body string, want int) {
				t.Helper()
				r := httptest.NewRequest("POST", desktopOrigin+path, strings.NewReader(body))
				r.Header.Set("Content-Type", "application/json")
				r.Header.Set("X-Cartquilt-Desktop", "1")
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, r)
				if w.Code != want {
					t.Fatalf("%s returned %d, want %d: %s", path, w.Code, want, w.Body)
				}
			}
			guard.eval = func(string) {
				post("/desktop/leave-check", fmt.Sprintf(`{"id":%d,"dirty":false}`, guard.id), 204)
			}
			begin := func() {
				guard.id++
				guard.answer = make(chan bool, 1)
				guard.check(action, guard.id, guard.answer, nil)
			}
			begin()
			firstReload := settled
			body := fmt.Sprintf(`{"name":"River","path":%q}`, filepath.Join(parent, "River"))
			post("/api/projects", body, 409)
			if _, err := service.NewProject(t.Context()); !errors.Is(err, errWindowAction) {
				t.Fatalf("native creation during reload: %v", err)
			}
			if entries, err := os.ReadDir(parent); err != nil || len(entries) != 0 || pickerCalls != 0 {
				t.Fatalf("creation started while reload was pending: entries=%v picker calls=%d error=%v", entries, pickerCalls, err)
			}

			firstReload()
			begin()
			firstReload() // A stale callback must not release the next reload.
			post("/api/projects", body, 409)
			settled()
			post("/api/projects", body, 201)
			if _, err := service.NewProject(t.Context()); err != nil {
				t.Fatal(err)
			}
			if pickerCalls != 1 {
				t.Fatalf("New Project opened %d sheets, want 1", pickerCalls)
			}
		})
	}
}

func TestUpdateRestartHonorsLeaveGuard(t *testing.T) {
	for _, tc := range []struct {
		name                                           string
		dirty, discard, helperOK, wantHelper, wantQuit bool
	}{
		{"clean", false, false, true, true, true},
		{"cancel dirty or pending save", true, false, true, false, false},
		{"discard", true, true, true, true, true},
		{"helper failed", false, false, false, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			guard := &leaveGuard{
				quit: func() { t.Error("quit without the update helper") },
				confirm: func(action leaveAction) bool {
					if action != restartForUpdate {
						t.Errorf("unexpected confirmation action %v", action)
					}
					return tc.discard
				},
			}
			guard.eval = func(string) {
				guard.reply(httptest.NewRecorder(), httptest.NewRequest("POST", "/desktop/leave-check", strings.NewReader(fmt.Sprintf(`{"id":1,"dirty":%t}`, tc.dirty))))
			}
			helperCalled := false
			applied := guard.requestUpdateRestart(func() bool {
				helperCalled = true
				return tc.helperOK
			})
			if helperCalled != tc.wantHelper || applied != tc.wantQuit || guard.quitting != tc.wantQuit {
				t.Fatalf("helper called=%v, applied=%v, quitting=%v", helperCalled, applied, guard.quitting)
			}
		})
	}
}
