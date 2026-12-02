package main

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestQuitGuard(t *testing.T) {
	for _, dirty := range []bool{false, true} {
		t.Run(fmt.Sprintf("dirty=%t", dirty), func(t *testing.T) {
			queried := make(chan struct{}, 1)
			prompts := make(chan [2]func(), 1)
			quit := make(chan struct{}, 1)
			g := quitGuard{
				eval:    func(string) { queried <- struct{}{} },
				confirm: func(stay, discard func()) { prompts <- [2]func(){stay, discard} },
				quit:    func() { quit <- struct{}{} },
			}
			check := func(id int) {
				t.Helper()
				if g.shouldQuit() || g.shouldQuit() {
					t.Fatal("quit before document answered")
				}
				select {
				case <-queried:
				case <-time.After(time.Second):
					t.Fatal("missing query")
				}
				r := httptest.NewRequest("POST", "/desktop/quit-check", strings.NewReader(fmt.Sprintf(`{"id":%d,"dirty":%t}`, id, dirty)))
				w := httptest.NewRecorder()
				g.reply(w, r)
				if w.Code != 204 {
					t.Fatalf("reply returned %d", w.Code)
				}
			}
			prompt := func() [2]func() {
				t.Helper()
				select {
				case actions := <-prompts:
					return actions
				case <-time.After(time.Second):
					t.Fatal("missing confirmation")
					return [2]func(){}
				}
			}
			check(1)
			if dirty {
				prompt()[0]() // Keep Editing; the next close must ask again.
				check(2)
				prompt()[1]()
			}
			select {
			case <-quit:
			case <-time.After(time.Second):
				t.Fatal("quit never completed")
			}
			if !g.shouldQuit() {
				t.Fatal("confirmed quit was intercepted")
			}
		})
	}
}
