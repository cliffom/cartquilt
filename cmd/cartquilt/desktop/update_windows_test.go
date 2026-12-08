package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestWindowsUpdateReplacesBothExecutablesAndRecovers(t *testing.T) {
	for _, test := range []string{"success", "missing CLI", "failed launch"} {
		t.Run(test, func(t *testing.T) {
			root := t.TempDir()
			stage := filepath.Join(root, "wails-update-test")
			write := func(base, name, contents string) {
				t.Helper()
				path := filepath.Join(base, name)
				if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(contents), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			want := func(base, name, contents string) {
				t.Helper()
				if data, err := os.ReadFile(filepath.Join(base, name)); string(data) != contents || err != nil {
					t.Fatalf("%s = %q, %v", name, data, err)
				}
			}
			for _, name := range windowsUpdateFiles {
				write(root, name, "old "+name)
				if test != "missing CLI" || name != "bin/cartquilt.exe" {
					write(filepath.Join(stage, "unpacked"), name, "new "+name)
				}
			}
			write(root, "my-project/project.json", "saved project")
			launched := false
			err := replaceWindowsUpdate(root, stage, func() error {
				launched = true
				for _, name := range windowsUpdateFiles {
					want(root, name, "new "+name)
				}
				if test == "failed launch" {
					return errors.New("launch failed")
				}
				return nil
			})
			if (err == nil) != (test == "success") || launched != (test != "missing CLI") {
				t.Fatalf("launch=%v error=%v", launched, err)
			}
			for _, name := range windowsUpdateFiles {
				version := "old"
				if test == "success" {
					version = "new"
				}
				want(root, name, version+" "+name)
			}
			want(root, "my-project/project.json", "saved project")
		})
	}
}
