package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"path/filepath"

	"cartquilt/cmd/cartquilt/desktop/internal/updatemetadata"
)

func main() {
	seed, err := base64.StdEncoding.Strict().DecodeString(os.Getenv("CARTQUILT_UPDATE_SIGNING_SEED"))
	if err != nil || len(seed) != ed25519.SeedSize {
		log.Fatal("CARTQUILT_UPDATE_SIGNING_SEED must contain a base64 Ed25519 seed")
	}
	key := ed25519.NewKeyFromSeed(seed)
	public := base64.StdEncoding.EncodeToString(key.Public().(ed25519.PublicKey))
	if len(os.Args) == 2 && os.Args[1] == "public-key" {
		fmt.Println(public)
		return
	}
	if len(os.Args) != 3 {
		log.Fatal("usage: update-metadata TAG ARCHIVE_DIRECTORY")
	}
	if public != os.Getenv("CARTQUILT_UPDATE_PUBLIC_KEY") {
		log.Fatal("the release signing seed does not match CARTQUILT_UPDATE_PUBLIC_KEY")
	}
	data, err := updatemetadata.Sign(os.Args[1], os.Args[2], key)
	if err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(os.Args[2], updatemetadata.Filename), data, 0o644); err != nil {
		log.Fatal(err)
	}
}
