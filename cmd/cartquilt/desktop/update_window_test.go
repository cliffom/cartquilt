//go:build darwin || windows

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"
)

func TestNativeUpdateWindow(t *testing.T) {
	if os.Getenv("CARTQUILT_RUN_UPDATE_SMOKE") != "1" {
		t.Skip("requires a native desktop session")
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe)
	cmd.Env = append(os.Environ(), "CARTQUILT_NATIVE_UPDATE_WINDOW_TEST=1")
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("native updater window: %v\n%s", err, output)
	}
}

type nativeUpdateFixture struct {
	installedUpdateFixture
	notes string
}

func (f nativeUpdateFixture) Check(ctx context.Context, req updater.CheckRequest) (*updater.Release, error) {
	release, err := f.installedUpdateFixture.Check(ctx, req)
	release.Notes = f.notes
	return release, err
}

func runNativeUpdateWindowFixture() error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	const editorName, updateName = "editor-test", "updater-test"
	const artifact = "native updater fixture archive"
	// Different lines make lost or reordered notes visible in the native
	// webview. The snapshot exceeds Wails' inline event size limit.
	var notesBuilder strings.Builder
	for line := range 400 {
		fmt.Fprintf(&notesBuilder, "Change %d ☀ & <em>plain text</em>\n", line)
	}
	notes := notesBuilder.String()
	var editor *application.WebviewWindow
	var restartPrompts atomic.Int32
	guard := &leaveGuard{
		eval: func(js string) { editor.ExecJS(js) },
		// Simulate Keep Editing after the real document reports a draft.
		confirm: func(action leaveAction) bool {
			if action == restartForUpdate {
				restartPrompts.Add(1)
			}
			return false
		},
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><input id="draft">
		<script type="module" src="/wails/runtime.js"></script>
		<script>
		addEventListener("beforeunload", event => {
			if (document.querySelector("#draft").value) event.preventDefault();
		});
		</script>`)
	})
	app := application.New(application.Options{
		Name: "Cartquilt update smoke test",
		Assets: application.AssetOptions{
			Handler: desktopHandler(handler, &desktopDialogs{}, guard),
		},
	})
	editor = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name: editorName, URL: desktopOrigin + "/", AllowSimpleEventEmit: true,
	})
	if err := app.Updater.Init(updater.Config{
		CurrentVersion: "1.0.0", Window: updater.WindowNone,
		Providers: []updater.Provider{nativeUpdateFixture{installedUpdateFixture(artifact), notes}},
	}); err != nil {
		return err
	}
	started, fail := make(chan struct{}), make(chan struct{})
	closed := make(chan struct{})
	result := make(chan error, 1)
	go func() {
		result <- func() error {
			if err := nativeUpdateStep(ctx, app, editorName, "editor ready", `document.querySelector("#draft")`, `document.querySelector("#draft").value = "my draft";`); err != nil {
				return err
			}
			go func() {
				defer close(closed)
				runUpdateWindow(app, editor, guard, updateName, func(_ context.Context, path string) error {
					data, err := os.ReadFile(path)
					if err == nil && string(data) != artifact {
						return errors.New("incorrect staged archive")
					}
					return err
				}, func() error {
					close(started)
					select {
					case <-fail:
					case <-ctx.Done():
					}
					return errors.New("fixture restart failed")
				})
			}()
			encodedNotes, _ := json.Marshal(notes)
			if err := nativeUpdateStep(ctx, app, updateName, "download offered with all notes",
				`document.querySelector("#status").textContent === "Update available" &&
				document.querySelector("#notes").textContent === `+string(encodedNotes),
				`document.querySelector("#action").click();`); err != nil {
				return err
			}
			if err := nativeUpdateStep(ctx, app, updateName, "restart offered", `document.querySelector("#status").textContent === "Update ready"`, `document.querySelector("#action").click();`); err != nil {
				return err
			}
			if err := nativeUpdateStep(ctx, app, updateName, "restart canceled", `document.querySelector("#message").textContent.includes("Cartquilt is still open")`, ""); err != nil {
				return err
			}
			if restartPrompts.Load() != 1 {
				return errors.New("the draft did not trigger the restart confirmation")
			}
			if err := nativeUpdateStep(ctx, app, editorName, "draft retained and editable",
				`(() => {
					const input = document.querySelector("#draft");
					input.focus();
					return input.value === "my draft" && document.activeElement === input;
				})()`, `document.querySelector("#draft").value = "";`); err != nil {
				return err
			}
			if err := nativeUpdateStep(ctx, app, updateName, "retry restart", `!document.querySelector("#action").disabled`, `document.querySelector("#action").click();`); err != nil {
				return err
			}
			select {
			case <-started:
			case <-ctx.Done():
				return errors.New("restart helper did not start")
			}
			if err := nativeUpdateStep(ctx, app, editorName, "editor input blocked while helper is starting",
				`(() => {
					const input = document.querySelector("#draft");
					input.focus();
					return document.activeElement !== input &&
						!window.dispatchEvent(new KeyboardEvent("keydown", {key:"s", cancelable:true}));
				})()`, ""); err != nil {
				return err
			}
			close(fail)
			if err := nativeUpdateStep(ctx, app, updateName, "restart error", `document.querySelector("#message").textContent.includes("fixture restart failed")`, ""); err != nil {
				return err
			}
			if err := nativeUpdateStep(ctx, app, editorName, "editor input restored after failure",
				`(() => {
					const input = document.querySelector("#draft");
					input.focus();
					return document.activeElement === input &&
						window.dispatchEvent(new KeyboardEvent("keydown", {key:"s", cancelable:true}));
				})()`, ""); err != nil {
				return err
			}
			if err := nativeUpdateStep(ctx, app, updateName, "close updater", `!document.querySelector("#close").disabled`, `document.querySelector("#close").click();`); err != nil {
				return err
			}
			select {
			case <-closed:
				return nil
			case <-ctx.Done():
				return errors.New("update window did not close")
			}
		}()
		app.Quit()
	}()
	if err := app.Run(); err != nil {
		return err
	}
	select {
	case err := <-result:
		return err
	default:
		return errors.New("native desktop exited before the updater flow finished")
	}
}

func nativeUpdateStep(ctx context.Context, app *application.App, name, step, condition, action string) error {
	event := "cartquilt:update-test:" + step
	done := make(chan struct{}, 1)
	off := app.Event.On(event, func(e *application.CustomEvent) {
		if e.Sender == name {
			select {
			case done <- struct{}{}:
			default:
			}
		}
	})
	defer off()
	signal, _ := json.Marshal("wails:event:emit:" + event)
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-done:
			return nil
		case <-ctx.Done():
			return fmt.Errorf("timed out waiting for %s", step)
		case <-tick.C:
			if window, ok := app.Window.GetByName(name); ok {
				window.ExecJS(`if (window._wails?.invoke && (` + condition + `)) {` + action +
					`window._wails.invoke(` + string(signal) + `); }`)
			}
		}
	}
}
