package mcpserver

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"

	"time"

	"github.com/gofrs/flock"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Both supported desktop platforms provide AF_UNIX in the user's private cache directory.
func socketPath() (string, error) {
	if path := os.Getenv("CARTQUILT_LIVE_SOCKET"); path != "" {
		if !filepath.IsAbs(path) {
			return "", errors.New("CARTQUILT_LIVE_SOCKET requires an absolute path")
		}
		return path, nil
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(cache, "Cartquilt", "live.sock"), nil
}
func ListenDesktop(server *mcp.Server) (io.Closer, error) {
	path, err := socketPath()
	if err != nil {
		return nil, err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return nil, err
	}
	lock := flock.New(path + ".lock")
	held, err := lock.TryLock()
	if err != nil {
		return nil, err
	}
	if !held {
		return nil, errors.New("another Cartquilt window owns the live session")
	}
	// A terminated process releases its lock but can leave the socket behind.
	if info, err := os.Lstat(path); err == nil && info.Mode()&os.ModeSocket != 0 {
		conn, probeErr := net.DialTimeout("unix", path, time.Second)
		if probeErr == nil {
			conn.Close()
			lock.Close()
			return nil, fmt.Errorf("desktop socket %s is already in use", path)
		}
		if !errors.Is(probeErr, connectionRefused) {
			lock.Close()
			return nil, fmt.Errorf("check desktop socket %s: %w", path, probeErr)
		}
		if err = os.Remove(path); err != nil {
			lock.Close()
			return nil, err
		}
	}
	listener, err := net.Listen("unix", path)
	if err != nil {
		lock.Close()
		return nil, fmt.Errorf("open desktop MCP socket %s: %w", path, err)
	}
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				_ = server.Run(context.Background(), &mcp.IOTransport{Reader: conn, Writer: conn})
			}()
		}
	}()
	return &desktopListener{listener, lock}, nil
}

type desktopListener struct {
	net.Listener
	lock *flock.Flock
}

func (s *desktopListener) Close() error { return errors.Join(s.Listener.Close(), s.lock.Close()) }

func ForwardDesktop(input io.Reader, output io.Writer) error {
	path, err := socketPath()
	if err != nil {
		return err
	}
	conn, err := net.DialTimeout("unix", path, 2*time.Second)
	if err != nil {
		return fmt.Errorf("open Cartquilt desktop before connecting in live mode: %w", err)
	}
	defer conn.Close()
	go func() { _, _ = io.Copy(conn, input); _ = conn.(*net.UnixConn).CloseWrite() }()
	_, err = io.Copy(output, conn)
	if errors.Is(err, net.ErrClosed) {
		return nil
	}
	return err
}
