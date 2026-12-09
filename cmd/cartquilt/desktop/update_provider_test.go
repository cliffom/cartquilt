package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"cartquilt/cmd/cartquilt/desktop/internal/updatemetadata"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/github"
)

type quietUpdaterHost struct{}

func (quietUpdaterHost) Emit(string, ...any) bool                              { return false }
func (quietUpdaterHost) OnEvent(string, func(any)) func()                      { return func() {} }
func (quietUpdaterHost) OpenWindow(updater.WindowOptions) updater.WindowHandle { return nil }
func (quietUpdaterHost) Quit()                                                 {}

func TestSignedDesktopRelease(t *testing.T) {
	const tag = "v2.0.0"
	key, seed, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	mac := updatemetadata.Archive(tag, updatemetadata.Mac)
	win := updatemetadata.Archive(tag, updatemetadata.Windows)
	for _, name := range []string{mac, win} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(name), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	manifest, err := updatemetadata.Sign(tag, dir, seed)
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, goos, arch, version, asset, problem string
	}{
		{"mac", "darwin", "arm64", "1.9.0", mac, ""},
		{"windows", "windows", "amd64", "2.0.0-preview.1", win, ""},
		{"up to date", "darwin", "arm64", "2.0.0", "", ""},
		{"ahead of latest", "darwin", "arm64", "2.1.0-preview.1", "", ""},
		{"missing asset", "darwin", "arm64", "1.0.0", "", "has no asset"},
		{"wrong tag asset", "darwin", "arm64", "1.0.0", "Cartquilt-v1.0.0-macos-arm64.zip", "missing Cartquilt-v2"},
		{"missing metadata", "darwin", "arm64", "1.0.0", mac, "HTTP 404"},
		{"tampered metadata", "darwin", "arm64", "1.0.0", mac, "metadata signature is invalid"},
		{"preview ignored", "darwin", "arm64", "1.0.0", mac, "outside the stable channel"},
		{"tampered download", "windows", "amd64", "1.0.0", win, "digest mismatch"},
		{"offline", "windows", "amd64", "1.0.0", win, "github: api request"},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/repos/" + updateRepository + "/releases/latest":
					assets := []map[string]any{{"name": "Cartquilt-" + tag + "-windows-x64.zip.sha256"}}
					if test.asset != "" {
						assets = append(assets, map[string]any{"name": test.asset, "size": len(test.asset)})
					}
					_ = json.NewEncoder(w).Encode(map[string]any{
						"tag_name": tag, "prerelease": test.name == "preview ignored", "assets": assets, "body": "Release notes",
					})
				case "/" + tag + "/" + updatemetadata.Filename:
					switch test.name {
					case "missing metadata":
						http.NotFound(w, r)
					case "tampered metadata":
						_, _ = w.Write([]byte(strings.Replace(string(manifest), "v2.0.0", "v2.0.1", 1)))
					default:
						_, _ = w.Write(manifest)
					}
				case "/" + tag + "/" + test.asset:
					content := test.asset
					if test.name == "tampered download" {
						content = "X" + content[1:]
					}
					_, _ = w.Write([]byte(content))
				default:
					t.Errorf("unexpected release request %s", r.URL.Path)
					http.NotFound(w, r)
				}
			}))
			defer server.Close()
			if test.name == "offline" {
				server.Close()
			}
			source, err := github.New(github.Config{
				Repository: updateRepository, BaseURL: server.URL, AssetMatcher: matchUpdateArchive, HTTPClient: server.Client(),
			})
			if err != nil {
				t.Fatal(err)
			}
			engine := updater.New(quietUpdaterHost{})
			if err := engine.Init(updater.Config{
				CurrentVersion: test.version, Platform: test.goos, Arch: test.arch, PublicKey: key,
				Providers: []updater.Provider{&signedReleaseProvider{source, server.Client(), server.URL + "/", key}},
			}); err != nil {
				t.Fatal(err)
			}
			ctx := context.Background()
			release, err := engine.Check(ctx)
			if test.problem != "" && test.name != "tampered download" {
				if err == nil || !strings.Contains(err.Error(), test.problem) {
					t.Fatalf("wanted %q, got %v", test.problem, err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if test.asset == "" {
				if release != nil {
					t.Fatalf("expected to be up to date, got %+v", release)
				}
				return
			}
			if release == nil || release.Version != "2.0.0" || release.Notes != "Release notes" {
				t.Fatalf("unexpected release: %+v", release)
			}
			err = engine.DownloadAndInstall(ctx)
			if test.problem != "" {
				if err == nil || !strings.Contains(err.Error(), test.problem) || engine.DownloadedPath() != "" {
					t.Fatalf("unverified download staged: path %q err %v", engine.DownloadedPath(), err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			staged := engine.DownloadedPath()
			defer os.RemoveAll(filepath.Dir(staged))
			if data, err := os.ReadFile(staged); err != nil || string(data) != test.asset {
				t.Fatalf("wrong staged archive %q: %v", data, err)
			}
		})
	}
}
