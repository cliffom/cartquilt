package main

/*
#include "reload_darwin.h"
*/
import "C"

import (
	"runtime/cgo"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func reloadWebView(window *application.WebviewWindow, force bool, settled func()) {
	application.InvokeSync(func() {
		result := cgo.NewHandle(settled)
		C.startWebViewReload(window.NativeWindow(), C.bool(force), C.uintptr_t(result))
	})
}

//export cartquiltReloadSettled
func cartquiltReloadSettled(result C.uintptr_t) {
	handle := cgo.Handle(result)
	defer handle.Delete()
	handle.Value().(func())()
}
