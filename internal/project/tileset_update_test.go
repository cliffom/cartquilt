package project

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"os"
	"path/filepath"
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
	review, apply, err := PrepareTilesetUpdate(saved.Path, imported.Revision, pack.ID, next)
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
