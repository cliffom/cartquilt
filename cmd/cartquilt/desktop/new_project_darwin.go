package main

/*
#include <stdint.h>
#include <stdlib.h>
void showNewProjectPanel(void *window, const char *previousPath, const char *message, uintptr_t result);
*/
import "C"

import (
	"runtime/cgo"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func chooseNewProject(window *application.WebviewWindow, previousPath, message string) (string, error) {
	answer := make(chan string, 1)
	handle := cgo.NewHandle(answer)
	defer handle.Delete()
	application.InvokeSync(func() {
		parent := window.NativeWindow()
		if parent == nil {
			answer <- ""
			return
		}
		previous, prompt := C.CString(previousPath), C.CString(message)
		defer C.free(unsafe.Pointer(previous))
		defer C.free(unsafe.Pointer(prompt))
		C.showNewProjectPanel(parent, previous, prompt, C.uintptr_t(handle))
	})
	return <-answer, nil
}

//export cartquiltNewProjectSelection
func cartquiltNewProjectSelection(handle C.uintptr_t, path *C.char) {
	cgo.Handle(handle).Value().(chan string) <- C.GoString(path)
}
