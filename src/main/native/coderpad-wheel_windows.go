// Only the two wheel messages inside the visible click-through editor are claimed.
// Built with the Go standard library for Windows; no runtime install is needed.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"sync/atomic"
	"syscall"
	"unsafe"
)

var (
	user32          = syscall.NewLazyDLL("user32.dll")
	setHook         = user32.NewProc("SetWindowsHookExW")
	unhook          = user32.NewProc("UnhookWindowsHookEx")
	nextHook        = user32.NewProc("CallNextHookEx")
	getMessage      = user32.NewProc("GetMessageW")
	translate       = user32.NewProc("TranslateMessage")
	dispatch        = user32.NewProc("DispatchMessageW")
	getAncestor     = user32.NewProc("GetAncestor")
	windowFromPoint = user32.NewProc("WindowFromPoint")
	getWindow       = user32.NewProc("GetWindow")
	isVisible       = user32.NewProc("IsWindowVisible")
	isMinimized     = user32.NewProc("IsIconic")
	screenToClient  = user32.NewProc("ScreenToClient")
	getDPI          = user32.NewProc("GetDpiForWindow")
	dpiAware        = user32.NewProc("SetProcessDpiAwarenessContext")
	systemParameter = user32.NewProc("SystemParametersInfoW")
	dwmAttribute    = syscall.NewLazyDLL("dwmapi.dll").NewProc("DwmGetWindowAttribute")
)

type point struct{ X, Y int32 }
type mouseInput struct {
	Point point
	Data  uint32
}
type target struct {
	window                   uintptr
	left, top, width, height float64 // Electron DIPs
}

// POINT is passed by value on Win64 (including ARM64).
func unobscured(hwnd uintptr, p point) bool {
	var cloaked uint32
	hr, _, _ := dwmAttribute.Call(hwnd, 14 /* DWMWA_CLOAKED */, uintptr(unsafe.Pointer(&cloaked)), unsafe.Sizeof(cloaked))
	if hr == 0 && cloaked != 0 {
		return false
	}
	packed := uint64(uint32(p.X)) | uint64(uint32(p.Y))<<32
	hit, _, _ := windowFromPoint.Call(uintptr(packed))
	if hit == 0 {
		return false
	}
	root, _, _ := getAncestor.Call(hit, 2 /* GA_ROOT */)
	if root == hwnd {
		return true
	}
	// Hit testing skips the overlay. Accept only if the hit window is below it.
	// Bound the walk in case windows are being reordered concurrently.
	for i := 0; root != 0 && i < 256; i++ {
		root, _, _ = getWindow.Call(root, 3 /* GW_HWNDPREV */)
		if root == hwnd {
			return true
		}
	}
	return false
}

func (t target) wheel(message uintptr, input *mouseInput) ([4]float64, bool) {
	var event [4]float64
	visible, _, _ := isVisible.Call(t.window)
	iconic, _, _ := isMinimized.Call(t.window)
	if visible == 0 || iconic != 0 {
		return event, false
	}

	p := input.Point
	ok, _, _ := screenToClient.Call(t.window, uintptr(unsafe.Pointer(&p)))
	dpi, _, _ := getDPI.Call(t.window)
	if ok == 0 || dpi == 0 {
		return event, false
	}
	x := float64(p.X)*96/float64(dpi) - t.left
	y := float64(p.Y)*96/float64(dpi) - t.top
	if x < 0 || y < 0 || x >= t.width || y >= t.height || !unobscured(t.window, input.Point) {
		return event, false
	}

	horizontal := message == 0x020E              // WM_MOUSEHWHEEL
	setting, pageSize := uintptr(0x68), t.height // SPI_GETWHEELSCROLLLINES
	if horizontal {
		setting, pageSize = 0x6C, t.width // SPI_GETWHEELSCROLLCHARS
	}
	var count uint32 = 3
	systemParameter.Call(setting, 0, uintptr(unsafe.Pointer(&count)), 0)
	scale := float64(count) * 16
	if count == 0xffffffff {
		scale = pageSize
	}
	// Preserve sub-detent deltas from touchpads and high-resolution wheels.
	delta := float64(int16(input.Data>>16)) * scale / 120
	if delta == 0 {
		return event, false
	}
	event[0], event[1] = x, y
	if horizontal {
		event[2] = delta
	} else {
		event[3] = -delta
	}
	return event, true
}

func run() error {
	if len(os.Args) != 2 {
		return fmt.Errorf("expected HWND")
	}
	handle, err := strconv.ParseUint(os.Args[1], 16, 64)
	if err != nil || handle == 0 {
		return fmt.Errorf("invalid HWND")
	}
	// The initial bounds and subsequent toolbar/resize changes use the same pipe.
	input := json.NewDecoder(os.Stdin)
	var current atomic.Pointer[target]
	updateBounds := func() error {
		var rect struct{ X, Y, Width, Height float64 }
		if err := input.Decode(&rect); err != nil {
			return err
		}
		if rect.Width <= 0 || rect.Height <= 0 {
			return fmt.Errorf("empty editor")
		}
		current.Store(&target{uintptr(handle), rect.X, rect.Y, rect.Width, rect.Height})
		return nil
	}
	if err := updateBounds(); err != nil {
		return err
	}

	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := dpiAware.Find(); err != nil {
		return err
	}
	if err := getDPI.Find(); err != nil {
		return err
	}
	ok, _, err := dpiAware.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
	if ok == 0 {
		ok, _, err = dpiAware.Call(^uintptr(2)) // Earlier Windows 10 releases support V1.
		if ok == 0 {
			return fmt.Errorf("set DPI awareness: %w", err)
		}
	}

	events := make(chan [4]float64, 128)
	callback := syscall.NewCallback(func(code int32, message, data uintptr) uintptr {
		if code == 0 && (message == 0x020A || message == 0x020E) {
			if event, owns := current.Load().wheel(message, (*mouseInput)(unsafe.Pointer(data))); owns {
				select {
				case events <- event:
					return 1
				default: // A stalled parent must not block the system hook.
				}
			}
		}
		result, _, _ := nextHook.Call(0, uintptr(code), message, data)
		return result
	})
	module, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	hook, _, err := setHook.Call(14 /* WH_MOUSE_LL */, callback, module, 0)
	if hook == 0 {
		return fmt.Errorf("install wheel hook: %w", err)
	}
	defer unhook.Call(hook)
	go func() {
		// The OS closes the parent's pipe even if Electron crashes.
		for updateBounds() == nil {
		}
		os.Exit(0)
	}()
	go func() {
		enc := json.NewEncoder(os.Stdout)
		if enc.Encode("ready") != nil {
			os.Exit(1)
		}
		for event := range events {
			if enc.Encode(event) != nil {
				os.Exit(1)
			}
		}
	}()
	var msg struct {
		window         uintptr
		message        uint32
		wparam, lparam uintptr
		time           uint32
		point          point
		private        uint32
	}
	for {
		n, _, err := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(n) == -1 {
			return err
		}
		if n == 0 {
			return nil
		}
		translate.Call(uintptr(unsafe.Pointer(&msg)))
		dispatch.Call(uintptr(unsafe.Pointer(&msg)))
	}
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
