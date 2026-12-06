package main

/*
#cgo LDFLAGS: -framework Cocoa -framework WebKit
#include <stdint.h>
void captureCartquiltCanvas(void *window, double x, double y, double width, double height, uintptr_t request);
*/
import "C"

import (
	"context"
	"errors"
	"runtime/cgo"
	"time"
	"unsafe"

	"cartquilt/internal/mcpserver"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func captureCanvas(ctx context.Context, window *application.WebviewWindow, bounds mcpserver.DesktopBounds) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	result := make(chan []byte, 1)
	application.InvokeAsync(func() {
		if ctx.Err() != nil {
			return
		}
		handle := cgo.NewHandle(result)
		C.captureCartquiltCanvas(window.NativeWindow(), C.double(bounds.X), C.double(bounds.Y), C.double(bounds.Width), C.double(bounds.Height), C.uintptr_t(handle))
	})
	select {
	case data := <-result:
		if len(data) == 0 {
			return nil, errors.New("the webview could not capture the canvas; bring Cartquilt into view and retry")
		}
		return data, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

//export completeCartquiltCapture
func completeCartquiltCapture(request C.uintptr_t, data unsafe.Pointer, length C.int) {
	handle := cgo.Handle(request)
	defer handle.Delete()
	handle.Value().(chan []byte) <- C.GoBytes(data, length)
}
