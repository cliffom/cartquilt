package main

/*
#include <stdbool.h>
#include <stdint.h>
void showDiscardSheet(void *window, bool quitting, bool restarting, uintptr_t result);
*/
import "C"

import (
	"runtime/cgo"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// Called from the guard's worker. Only the worker waits for the sheet.
func confirmDiscard(window *application.WebviewWindow, action leaveAction) bool {
	answer := make(chan bool, 1)
	handle := cgo.NewHandle(answer)
	defer handle.Delete()
	application.InvokeSync(func() {
		parent := window.NativeWindow()
		if parent == nil {
			answer <- false
			return
		}
		C.showDiscardSheet(parent, C.bool(action == quitApp), C.bool(action == restartForUpdate), C.uintptr_t(handle))
	})
	return <-answer
}

//export cartquiltDiscardResult
func cartquiltDiscardResult(handle C.uintptr_t, discard C.int) {
	cgo.Handle(handle).Value().(chan bool) <- discard != 0
}
