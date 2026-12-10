package editor

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"cartquilt/internal/project"
)

// These stages run serially so each allocation delta has a defined owner.
// The production desktop probe measures their overlap and WebKit footprint.
func BenchmarkSandboxProjectOpen(b *testing.B) {
	path := os.Getenv("CARTQUILT_BENCH_MANIFEST")
	if path == "" {
		b.Skip("set CARTQUILT_BENCH_MANIFEST to the Sandbox manifest")
	}
	input := project.OpenInput{Path: path}
	saved, err := project.Open(input)
	if err != nil {
		b.Fatal(err)
	}
	var imageURL string
	for _, pack := range saved.Project.ArtworkImports {
		for _, asset := range pack.Assets {
			if name, ok := strings.CutPrefix(asset.ID, "tile:"); ok {
				imageURL = "/api/artwork-assets/tile/" + name
				break
			}
		}
	}
	if imageURL == "" {
		b.Fatal("fixture needs imported tiles")
	}
	web := fstest.MapFS{}
	handler := New(&saved, web)
	discard := func(b *testing.B, path string, want int) {
		b.Helper()
		w := &discardResponse{header: make(http.Header)}
		handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.status != want {
			b.Fatalf("%s: status %d, want %d", path, w.status, want)
		}
	}
	benchmarks := []struct {
		name string
		run  func(*testing.B)
	}{
		{"ManifestRead", func(b *testing.B) {
			if _, err := os.ReadFile(saved.Path); err != nil {
				b.Fatal(err)
			}
		}},
		{"OpenReadDecodeValidate", func(b *testing.B) {
			if _, err := project.Open(input); err != nil {
				b.Fatal(err)
			}
		}},
		{"WorkspaceRegister", func(*testing.B) {
			New(nil, web).RegisterProject(saved)
		}},
		{"SnapshotResponse", func(b *testing.B) {
			discard(b, "/api/project", http.StatusOK)
		}},
		{"RevisionPoll", func(b *testing.B) {
			discard(b, "/api/project?since="+saved.Revision, http.StatusNoContent)
		}},
		{"AssetCatalog", func(b *testing.B) {
			discard(b, "/api/artwork-assets", http.StatusOK)
		}},
		{"ImportedTile", func(b *testing.B) {
			discard(b, imageURL, http.StatusOK)
		}},
	}
	// Warm the editor cache for individual request comparisons, not Open.
	discard(b, "/api/project?since="+saved.Revision, http.StatusNoContent)
	for _, item := range benchmarks {
		b.Run(item.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				item.run(b)
			}
		})
	}
}

type discardResponse struct {
	header http.Header
	status int
}

func (w *discardResponse) Header() http.Header    { return w.header }
func (w *discardResponse) WriteHeader(status int) { w.status = status }
func (w *discardResponse) Write(p []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	return len(p), nil
}
