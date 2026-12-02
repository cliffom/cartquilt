package project

import "golang.org/x/sys/unix"

func publishStarter(stage, dir string) error {
	return unix.RenamexNp(stage, dir, unix.RENAME_EXCL)
}
