package mcpserver

import (
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDesktopPreservesActiveSocketAndReclaimsAbandonedSocket(t *testing.T) {
	root := os.TempDir()
	if _, err := os.Stat("/tmp"); err == nil {
		root = "/tmp"
	}
	folder, err := os.MkdirTemp(root, "cq-sock-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(folder)
	path := filepath.Join(folder, "live.sock")
	t.Setenv("CARTQUILT_LIVE_SOCKET", path)
	active, err := net.ListenUnix("unix", &net.UnixAddr{Name: path, Net: "unix"})
	if err != nil {
		t.Fatal(err)
	}
	active.SetUnlinkOnClose(false)
	defer active.Close()
	if listener, err := ListenDesktop(New()); err == nil {
		listener.Close()
		t.Fatal("replaced active listener")
	}
	conn, err := net.DialTimeout("unix", path, time.Second)
	if err != nil {
		t.Fatalf("original listener unreachable: %v", err)
	}
	conn.Close()
	active.Close()
	recovered, err := ListenDesktop(New())
	if err != nil {
		t.Fatalf("recover abandoned socket: %v", err)
	}
	recovered.Close()
}
