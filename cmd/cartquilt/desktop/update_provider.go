package main

import (
	"context"
	"crypto/ed25519"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"cartquilt/cmd/cartquilt/desktop/internal/updatemetadata"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/github"
)

const updateRepository = "cliffom/cartquilt"
const updateDownloads = "https://github.com/" + updateRepository + "/releases/download/"

type signedReleaseProvider struct {
	*github.Provider
	client    *http.Client
	downloads string
	key       ed25519.PublicKey
}

func matchUpdateArchive(req updater.CheckRequest, assets []github.ReleaseAsset) int {
	platform := updatePlatform(req.Platform, req.Arch)
	if platform == "" {
		return -1
	}
	for i, asset := range assets {
		tag, ok := strings.CutPrefix(asset.Name, "Cartquilt-")
		if !ok {
			continue
		}
		tag, ok = strings.CutSuffix(tag, "-"+platform+".zip")
		if ok && updatemetadata.StableTag(tag) {
			return i
		}
	}
	return -1
}

func updatePlatform(goos, arch string) string {
	switch {
	case goos == "darwin" && arch == "arm64":
		return updatemetadata.Mac
	case goos == "windows" && arch == "amd64":
		return updatemetadata.Windows
	default:
		return ""
	}
}

func (p *signedReleaseProvider) Check(ctx context.Context, req updater.CheckRequest) (*updater.Release, error) {
	release, err := p.Provider.Check(ctx, req)
	if err != nil || release == nil {
		return nil, err
	}
	tag := "v" + release.Version
	if release.Channel != "stable" || !updatemetadata.StableTag(tag) {
		return nil, errors.New("GitHub returned a release outside the stable channel")
	}
	name := updatemetadata.Archive(tag, updatePlatform(req.Platform, req.Arch))
	if release.Artifact.Filename != name {
		return nil, fmt.Errorf("the release is missing %s", name)
	}
	body, err := p.open(ctx, tag, updatemetadata.Filename)
	if err != nil {
		return nil, fmt.Errorf("fetch signed metadata for %s: %w", tag, err)
	}
	defer body.Close()
	const maxMetadata = 16 << 10
	data, err := io.ReadAll(io.LimitReader(body, maxMetadata+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxMetadata {
		return nil, errors.New("update metadata exceeds the size limit")
	}
	proof, err := updatemetadata.Verify(data, tag, name, p.key)
	if err != nil {
		return nil, err
	}
	release.Verification = &updater.Verification{
		DigestAlgo: "sha256", Digest: proof.SHA256,
		SignatureAlgo: "ed25519", Signature: proof.Signature,
	}
	// Keep Wails' verified archive intact for native unpacking. Ditto
	// preserves Apple metadata, and Windows installs the GUI and CLI together.
	release.Artifact.Filename = "Cartquilt.update"
	return release, nil
}

func (p *signedReleaseProvider) Download(ctx context.Context, rel *updater.Release, dst io.Writer, progress func(int64, int64)) error {
	tag := "v" + rel.Version
	name := updatemetadata.Archive(tag, updatePlatform(rel.Artifact.Platform, rel.Artifact.Arch))
	body, err := p.open(ctx, tag, name)
	if err != nil {
		return err
	}
	defer body.Close()
	if rel.Artifact.Size <= 0 || rel.Artifact.Size > 512<<20 {
		return errors.New("invalid release archive size")
	}
	var written int64
	report := func(n int) {
		written += int64(n)
		progress(written, rel.Artifact.Size)
	}
	n, err := io.Copy(updateProgressWriter{dst, report}, io.LimitReader(body, rel.Artifact.Size+1))
	if err == nil && n != rel.Artifact.Size {
		return errors.New("download size differs from the published release")
	}
	return err
}

func (p *signedReleaseProvider) open(ctx context.Context, tag, asset string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.downloads+tag+"/"+asset, nil)
	if err != nil {
		return nil, err
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("%s returned HTTP %d", asset, resp.StatusCode)
	}
	return resp.Body, nil
}

type updateProgressWriter struct {
	io.Writer
	report func(int)
}

func (w updateProgressWriter) Write(p []byte) (int, error) {
	n, err := w.Writer.Write(p)
	w.report(n)
	return n, err
}
