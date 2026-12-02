package project

import "golang.org/x/sys/windows"

func publishStarter(stage, dir string) error {
	from, err := windows.UTF16PtrFromString(stage)
	if err != nil {
		return err
	}
	to, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	return windows.MoveFileEx(from, to, 0)
}
