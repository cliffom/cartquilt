package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
)

func TestTilesetUpdateOnlyPublishesReviewedPixels(t *testing.T) {
	saved, err := Create(CreateInput{Path: filepath.Join(t.TempDir(), "tileset"), Name: "Tileset"})
	if err != nil {
		t.Fatal(err)
	}
	sheet := image.NewNRGBA(image.Rect(0, 0, 16, 8))
	original, err := encodeArtworkCell(sheet)
	if err != nil {
		t.Fatal(err)
	}
	imported, err := ImportArtwork(saved.Path, ImportArtworkInput{BaseRevision: saved.Revision, Kind: "tiles", PNGName: "Terrain.png", PNG: original})
	if err != nil {
		t.Fatal(err)
	}
	pack := imported.Project.ArtworkImports[0]
	sheet.SetNRGBA(11, 3, color.NRGBA{R: 255, A: 255})
	next, err := encodeArtworkCell(sheet)
	if err != nil {
		t.Fatal(err)
	}
	review, apply, err := PrepareTilesetUpdate(saved.Path, imported.Revision, pack.ID, next, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(review.Changes) != 1 || review.Changes[0].TileID != pack.Assets[1].ID || review.Changes[0].Cell != (Point{X: 1}) {
		t.Fatalf("unexpected changes: %+v", review.Changes)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(saved.Path), artworkBlobDir, review.Source+".png")); !os.IsNotExist(err) {
		t.Fatalf("preview wrote the replacement before confirmation: %v", err)
	}
	written, err := apply()
	if err != nil {
		t.Fatal(err)
	}
	updated := written.Project.ArtworkImports[0]
	if updated.ID != pack.ID || updated.Assets[0].Image != pack.Assets[0].Image {
		t.Fatalf("untouched tiles changed: %+v", updated)
	}
	if !slices.EqualFunc(pack.Assets, updated.Assets, func(a, b ImportedArtwork) bool {
		return a.ID == b.ID && a.Name == b.Name && *a.SourceCell == *b.SourceCell
	}) {
		t.Fatalf("pack entries changed identity: %+v", updated.Assets)
	}
	data, err := readArtworkBlob(saved.Path, updated.Source)
	if err != nil || !bytes.Equal(data, next) {
		t.Fatalf("source digest is not the reviewed replacement: %v", err)
	}
	if _, err := apply(); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("obsolete review applied again: %v", err)
	}
}

func TestTiledUpdatePreservesSpacedStampAndLegacyTransparency(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	if err := os.WriteFile(path, []byte(`{"version":1,"id":"room","name":"Room","scenes":[]}`), 0600); err != nil {
		t.Fatal(err)
	}
	saved, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	sheet := image.NewNRGBA(image.Rect(0, 0, 39, 20))
	key := color.NRGBA{R: 255, B: 255, A: 255}
	sheet.SetNRGBA(2, 2, key)
	encode := func() []byte {
		t.Helper()
		data, err := encodeArtworkCell(sheet)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	packInput := ImportArtworkInput{
		BaseRevision: saved.Revision, Kind: "tiled", PNGName: "sheet.png", PNG: encode(),
		ManifestName: "sheet.tsx",
		Manifest:     []byte(`<tileset tilewidth="16" tileheight="16" tilecount="2" columns="2" margin="2" spacing="3"><image source="sheet.png" trans="ff00ff"/></tileset>`),
	}
	imported, err := ImportArtwork(path, packInput)
	if err != nil {
		t.Fatal(err)
	}
	legacyProject := imported.Project
	legacyProject.ArtworkImports[0].TransparentColor = ""
	legacy, err := json.Marshal(legacyProject)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, legacy, 0600); err != nil {
		t.Fatal(err)
	}
	previous, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	pack := previous.Project.ArtworkImports[0]
	green := color.NRGBA{G: 128, A: 255}
	sheet.SetNRGBA(2, 2, color.NRGBA{})
	sheet.SetNRGBA(29, 10, green)
	review, apply, err := PrepareTilesetUpdate(path, previous.Revision, pack.ID, encode(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(review.Changes) != 1 || review.Changes[0].TileID != pack.Assets[4].ID || review.Changes[0].Cell != (Point{X: 1}) {
		t.Fatalf("unexpected changes: %+v", review.Changes)
	}
	updated, err := apply()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Revision == imported.Revision {
		t.Fatal("replacement did not advance revision")
	}
	after := updated.Project.ArtworkImports[0]
	if after.ID != pack.ID || after.TransparentColor != "ff00ff" ||
		!reflect.DeepEqual(after.TileSheet, pack.TileSheet) ||
		!reflect.DeepEqual(after.Assets[4].Tiled, pack.Assets[4].Tiled) {
		t.Fatalf("replacement changed the import identities or rules: %+v", after)
	}
	for i, asset := range after.Assets {
		if asset.ID != pack.Assets[i].ID || (asset.Image != pack.Assets[i].Image) != (i == 7) {
			t.Fatalf("unexpected cell change at index %d: %+v", i, asset)
		}
	}

	// Keep the key even after replacing the last occurrence in the raw source.
	sheet.SetNRGBA(29, 10, key)
	sheet.SetNRGBA(2, 2, key)
	_, replace, err := PrepareTilesetUpdate(path, updated.Revision, pack.ID, encode(), nil)
	if err != nil {
		t.Fatal(err)
	}
	keyed, err := replace()
	if err != nil {
		t.Fatal(err)
	}
	data, err := ReadArtworkSheet(path, keyed.Project, pack.ID)
	if err != nil {
		t.Fatal(err)
	}
	preview, err := decodeArtworkPNG(data)
	if err != nil {
		t.Fatal(err)
	}
	if got := color.NRGBAModel.Convert(preview.At(29, 10)); got != (color.NRGBA{}) {
		t.Fatalf("new keyed pixel is visible: %v", got)
	}
}

func TestTiledUpdateRecoversMissingLayoutAndCommitsMarginPixels(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	if err := os.WriteFile(path, []byte(`{"version":1,"id":"room","name":"Room","scenes":[]}`), 0600); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	img := image.NewNRGBA(image.Rect(0, 0, 12, 12))
	png, err := encodeArtworkCell(img)
	if err != nil {
		t.Fatal(err)
	}
	definition := &TilesetDefinition{
		Name: "sheet.tsx",
		Data: []byte(`<tileset tilewidth="8" tileheight="8" tilecount="1" columns="1" margin="2"><image source="original.png" trans="ff00ff"/></tileset>`),
	}
	imported, err := ImportArtwork(path, ImportArtworkInput{
		BaseRevision: before.Revision, Kind: "tiled", PNGName: "original.png",
		PNG: png, Manifest: definition.Data, ManifestName: definition.Name,
	})
	if err != nil {
		t.Fatal(err)
	}
	project := imported.Project
	pack := &project.ArtworkImports[0]
	pack.TileSheet, pack.TransparentColor, pack.SheetPreview = nil, "", ""
	raw, err := json.Marshal(project)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	legacy, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	img.SetNRGBA(0, 0, color.NRGBA{R: 80, A: 255})
	next, err := encodeArtworkCell(img)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := PrepareTilesetUpdate(path, legacy.Revision, pack.ID, next, nil); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected a legacy definition error, got %v", err)
	}
	review, apply, err := PrepareTilesetUpdate(path, legacy.Revision, pack.ID, next, definition)
	if err != nil {
		t.Fatal(err)
	}
	if !review.SourceOnly || len(review.Changes) != 0 {
		t.Fatalf("margin change should only affect the source: %+v", review)
	}
	updated, err := apply()
	if err != nil {
		t.Fatal(err)
	}
	got := updated.Project.ArtworkImports[0]
	if updated.Revision == legacy.Revision || got.Source != review.Source || got.SheetPreview == "" ||
		got.TileSheet == nil || got.TileSheet.Margin != 2 || got.TransparentColor != "ff00ff" ||
		!reflect.DeepEqual(got.Assets, pack.Assets) {
		t.Fatalf("legacy import was not updated in place: %+v", got)
	}
}
