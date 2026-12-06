package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"math"
	"time"
	"unsafe"

	"cartquilt/internal/mcpserver"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/w32"
	"golang.org/x/sys/windows"
)

var (
	captureUser32 = windows.NewLazySystemDLL("user32.dll")
	printWindow   = captureUser32.NewProc("PrintWindow")
	isIconic      = captureUser32.NewProc("IsIconic")
)

func captureCanvas(ctx context.Context, window *application.WebviewWindow, bounds mcpserver.DesktopBounds) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	result := make(chan *image.RGBA, 1)
	application.InvokeAsync(func() {
		if ctx.Err() == nil {
			result <- captureWindowClient(w32.HWND(uintptr(window.NativeWindow())), bounds)
		}
	})
	select {
	case pixels := <-result:
		if pixels == nil {
			return nil, errors.New("WebView2 could not capture the canvas; bring Cartquilt into view and retry")
		}
		var data bytes.Buffer
		err := png.Encode(&data, pixels)
		return data.Bytes(), err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func captureWindowClient(window w32.HWND, bounds mcpserver.DesktopBounds) *image.RGBA {
	minimized, _, _ := isIconic.Call(uintptr(window))
	rect := w32.GetClientRect(window)
	if rect == nil || minimized != 0 || !w32.IsWindowVisible(window) {
		return nil
	}
	width, height := int(rect.Right), int(rect.Bottom)
	if width < 1 || height < 1 || width > 8192 || height > 8192 {
		return nil
	}
	left := max(0, int(math.Floor(bounds.X*bounds.Scale)))
	top := max(0, int(math.Floor(bounds.Y*bounds.Scale)))
	right := min(width, int(math.Ceil((bounds.X+bounds.Width)*bounds.Scale)))
	bottom := min(height, int(math.Ceil((bounds.Y+bounds.Height)*bounds.Scale)))
	if right <= left || bottom <= top {
		return nil
	}
	source := w32.GetDC(window)
	if source == 0 {
		return nil
	}
	defer w32.ReleaseDC(window, source)
	dc := w32.CreateCompatibleDC(source)
	if dc == 0 {
		return nil
	}
	defer w32.DeleteDC(dc)
	info := w32.BITMAPINFO{BmiHeader: w32.BITMAPINFOHEADER{
		BiSize: uint32(unsafe.Sizeof(w32.BITMAPINFOHEADER{})), BiWidth: int32(width), BiHeight: -int32(height),
		BiPlanes: 1, BiBitCount: 32,
	}}
	var bits unsafe.Pointer
	bitmap := w32.CreateDIBSection(source, &info, 0, &bits, 0, 0)
	if bitmap == 0 || bits == nil {
		return nil
	}
	defer w32.DeleteObject(w32.HGDIOBJ(bitmap))
	old := w32.SelectObject(dc, w32.HGDIOBJ(bitmap))
	if old == 0 {
		return nil
	}
	defer w32.SelectObject(dc, old)
	const clientWithComposition = 3 // PW_CLIENTONLY | PW_RENDERFULLCONTENT
	ok, _, _ := printWindow.Call(uintptr(window), uintptr(dc), clientWithComposition)
	if ok == 0 {
		return nil
	}
	sourcePixels := unsafe.Slice((*byte)(bits), width*height*4)
	image := image.NewRGBA(image.Rect(0, 0, right-left, bottom-top))
	var varied bool
	first := (top*width + left) * 4
	for y := top; y < bottom; y++ {
		for x := left; x < right; x++ {
			src := (y*width + x) * 4
			dst := (y-top)*image.Stride + (x-left)*4
			b, g, r := sourcePixels[src], sourcePixels[src+1], sourcePixels[src+2]
			varied = varied || b != sourcePixels[first] || g != sourcePixels[first+1] || r != sourcePixels[first+2]
			image.Pix[dst], image.Pix[dst+1], image.Pix[dst+2], image.Pix[dst+3] = r, g, b, 255
		}
	}
	if !varied {
		return nil
	}
	return image
}
