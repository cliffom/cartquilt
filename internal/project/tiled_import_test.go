package project

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestImportTiledSheetSpacingAndSourceIDs(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	manifest := []byte(`{"version":1,"id":"room","name":"Room","scenes":[]}`)
	if err := os.WriteFile(path, manifest, 0600); err != nil {
		t.Fatal(err)
	}
	before, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	sheet := image.NewNRGBA(image.Rect(0, 0, 21, 10))
	colors := []color.NRGBA{{R: 255, A: 255}, {B: 255, A: 255}}
	for i, fill := range colors {
		for y := range 8 {
			for x := range 8 {
				sheet.SetNRGBA(1+i*11+x, 1+y, fill)
			}
		}
	}
	var pngData bytes.Buffer
	if err := png.Encode(&pngData, sheet); err != nil {
		t.Fatal(err)
	}
	input := ImportArtworkInput{
		BaseRevision: before.Revision,
		Kind:         "tiled",
		PNGName:      "sheet.png",
		PNG:          pngData.Bytes(),
		ManifestName: "sheet.tsj",
		Manifest:     []byte(`{"type":"tileset","name":"Two tiles","image":"images/sheet.png","tilewidth":8,"tileheight":8,"tilecount":2,"columns":2,"margin":1,"spacing":3}`),
	}
	for _, data := range [][]byte{
		bytes.Replace(input.Manifest, []byte(`"spacing":3`), []byte(`"spacing":4`), 1),
		bytes.Replace(input.Manifest, []byte(`"tilewidth":8`), []byte(`"tilewidth":24`), 1),
		[]byte(`{"type":"tileset","tilewidth":8,"tileheight":8,"tilecount":1,"columns":0,"tiles":[{"id":2,"image":"sheet.png"}]}`),
	} {
		bad := input
		bad.Manifest = data
		if _, err := ImportArtwork(path, bad); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected an invalid Tiled definition, got %v", err)
		}
	}
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(after, manifest) {
		t.Fatalf("failed import changed the project: %v", err)
	}
	if _, err := ImportArtwork(path, input); err != nil {
		t.Fatal(err)
	}
	saved, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	assets := saved.Project.ArtworkImports[0].Assets
	if len(assets) != len(colors) {
		t.Fatalf("got %d cells, want %d", len(assets), len(colors))
	}
	for id, asset := range assets {
		want := &TiledStamp{ID: id, Width: 1, Height: 1, Cells: []string{asset.ID}}
		if !reflect.DeepEqual(asset.Tiled, want) {
			t.Fatalf("tile %d metadata = %+v, want %+v", id, asset.Tiled, want)
		}
		data, err := readArtworkBlob(path, asset.Image)
		if err != nil {
			t.Fatal(err)
		}
		cell, err := png.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		for y := range 8 {
			for x := range 8 {
				if pixel := color.NRGBAModel.Convert(cell.At(x, y)); pixel != colors[id] {
					t.Fatalf("tile %d pixel (%d,%d) = %v, want %v", id, x, y, pixel, colors[id])
				}
			}
		}
	}
}
