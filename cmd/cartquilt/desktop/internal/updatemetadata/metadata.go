package updatemetadata

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
)

const Filename = "Cartquilt-update.json"

const (
	Mac     = "macos-arm64"
	Windows = "windows-x64"
)

const tagPrefix = `^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)`

var stableTag = regexp.MustCompile(tagPrefix + `$`)
var releaseTag = regexp.MustCompile(tagPrefix + `(-preview\.[1-9][0-9]*)?$`)

func StableTag(tag string) bool { return stableTag.MatchString(tag) }

func Archive(tag, platform string) string {
	return "Cartquilt-" + tag + "-" + platform + ".zip"
}

type ArchiveProof struct {
	SHA256    []byte `json:"sha256"`
	Signature []byte `json:"signature"`
}

type manifest struct {
	Tag      string                  `json:"tag"`
	Archives map[string]ArchiveProof `json:"archives"`
}

type signedManifest struct {
	Manifest  json.RawMessage `json:"manifest"`
	Signature []byte          `json:"signature"`
}

// Sign binds both platform filenames and digests to the release tag. The
// per-archive signature also lets Wails verify the streamed download itself.
func Sign(tag, dir string, key ed25519.PrivateKey) ([]byte, error) {
	if !releaseTag.MatchString(tag) {
		return nil, errors.New("invalid Cartquilt release tag")
	}
	m := manifest{Tag: tag, Archives: make(map[string]ArchiveProof)}
	for _, platform := range []string{Mac, Windows} {
		name := Archive(tag, platform)
		digest, err := archiveDigest(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		m.Archives[name] = ArchiveProof{digest, ed25519.Sign(key, digest)}
	}
	raw, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	return json.Marshal(signedManifest{raw, ed25519.Sign(key, raw)})
}

func Verify(data []byte, tag, name string, key ed25519.PublicKey) (ArchiveProof, error) {
	var signed signedManifest
	if err := json.Unmarshal(data, &signed); err != nil {
		return ArchiveProof{}, fmt.Errorf("invalid update metadata: %w", err)
	}
	if len(key) != ed25519.PublicKeySize || !ed25519.Verify(key, signed.Manifest, signed.Signature) {
		return ArchiveProof{}, errors.New("update metadata signature is invalid")
	}
	var m manifest
	if err := json.Unmarshal(signed.Manifest, &m); err != nil {
		return ArchiveProof{}, fmt.Errorf("invalid signed manifest: %w", err)
	}
	proof, found := m.Archives[name]
	if m.Tag != tag || !found {
		return ArchiveProof{}, errors.New("signed metadata does not match the release archive")
	}
	if len(proof.SHA256) != sha256.Size || !ed25519.Verify(key, proof.SHA256, proof.Signature) {
		return ArchiveProof{}, errors.New("archive digest or signature is invalid")
	}
	return proof, nil
}

func archiveDigest(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	hash := sha256.New()
	n, err := io.Copy(hash, f)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, fmt.Errorf("%s is empty", path)
	}
	return hash.Sum(nil), nil
}
