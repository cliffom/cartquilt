package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAppendArtworkImportPreservesCatalogMetadata(t *testing.T) {
	for _, tc := range []struct{ key, earlierKey string }{
		{"artworkImports", ""},
		{"ArtworkImports", ""},
		{"ARTWORKIMPORTS", "artworkImports"},
	} {
		t.Run(tc.key, func(t *testing.T) {
			checkAppendArtworkImport(t, tc.key, tc.earlierKey)
		})
	}
}

func checkAppendArtworkImport(t *testing.T, catalogKey, earlierKey string) {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "project.json")
	floor, err := os.ReadFile("../../web/static/starter/floor.png")
	if err != nil {
		t.Fatal(err)
	}
	wall, err := os.ReadFile("../../web/static/starter/wall.png")
	if err != nil {
		t.Fatal(err)
	}
	digest := artworkDigest(floor)
	if err := os.MkdirAll(filepath.Join(dir, artworkBlobDir), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, artworkBlobDir, digest+".png"), floor, 0600); err != nil {
		t.Fatal(err)
	}
	const firstID = "import-11111111111111111111111111111111"
	const floorID = "tile:asset-11111111111111111111111111111111"
	firstPack := fmt.Sprintf(`{"id":%q,"name":"Floor","source":%q,"credit":{"artist":"Weaver"},"assets":[
		{"id":%q,"name":"Floor","kind":"tile","width":8,"height":8,"image":%q,"ordinal":9007199254740993}
	]}`, firstID, digest, floorID, digest)
	var earlier string
	if earlierKey != "" {
		earlier = fmt.Sprintf(`%q:[],`, earlierKey)
	}
	manifest := fmt.Sprintf(`{"version":1,"id":"room","name":"Room","scenes":[],%s%q:[%s]}`, earlier, catalogKey, firstPack)
	if err := os.WriteFile(path, []byte(manifest), 0600); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	input := ImportArtworkInput{BaseRevision: before.Revision, Kind: "tiles", PNGName: "wall.png", PNG: wall}
	for _, tc := range []struct {
		revision, importID string
		want               error
	}{
		{before.Revision, firstID, ErrInvalidInput},
		{"stale", "", ErrStaleRevision},
	} {
		rejected := input
		rejected.BaseRevision, rejected.ImportID = tc.revision, tc.importID
		if _, err := ImportArtwork(path, rejected); !errors.Is(err, tc.want) {
			t.Fatalf("rejected import: got %v, want %v", err, tc.want)
		}
		data, err := os.ReadFile(path)
		if err != nil || string(data) != manifest {
			t.Fatalf("rejected import changed the manifest: %s, %v", data, err)
		}
	}

	written, err := ImportArtwork(path, input)
	if err != nil {
		t.Fatal(err)
	}
	room, err := AddScene(path, AddSceneInput{BaseRevision: written.Revision, Name: "Hall", Width: 4, Height: 4})
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	packs := reopened.Project.ArtworkImports
	if reopened.Revision != room.Revision || written.Revision == before.Revision || len(packs) != 2 ||
		packs[0].ID != firstID || len(packs[0].Assets) != 1 || packs[0].Assets[0].ID != floorID ||
		packs[1].Name != "wall" || len(packs[1].Assets) != 1 {
		t.Fatalf("unexpected catalog after reopen: %+v", reopened)
	}
	for i, want := range [][]byte{floor, wall} {
		asset := packs[i].Assets[0]
		image, err := (Saved{Path: path, Snapshot: reopened}).ReadImportedArtwork("tile", strings.TrimPrefix(asset.ID, "tile:"))
		if err != nil || !bytes.Equal(image, want) {
			t.Fatalf("could not resolve image for %s: %v", asset.ID, err)
		}
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(data, &fields); err != nil {
		t.Fatal(err)
	}
	for key := range fields {
		if key != catalogKey && key != earlierKey && strings.EqualFold(key, catalogKey) {
			t.Fatalf("unexpected second catalog key %q", key)
		}
	}
	if earlierKey != "" && string(fields[earlierKey]) != "[]" {
		t.Fatalf("earlier catalog %q changed: %s", earlierKey, fields[earlierKey])
	}
	var saved []struct {
		Credit struct{ Artist string }
		Assets []struct{ Ordinal json.Number }
	}
	if err := json.Unmarshal(fields[catalogKey], &saved); err != nil {
		t.Fatal(err)
	}
	first := saved[0]
	if first.Credit.Artist != "Weaver" || first.Assets[0].Ordinal.String() != "9007199254740993" {
		t.Fatalf("lost import or asset metadata: %+v", first)
	}
}
