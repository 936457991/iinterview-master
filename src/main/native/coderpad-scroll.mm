// This tap receives only scroll-wheel events. All coordinates are in points.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <node_api.h>
#include <memory>

namespace {
struct Wheel { double x, y, dx, dy; };
__weak NSWindow *window;
CGRect editor;
CFMachPortRef tap;
CFRunLoopSourceRef source;
napi_threadsafe_function deliver;
bool gestureOwned;
CGPoint anchor;

void stop() {
  if (tap) {
    CFMachPortInvalidate(tap);
    CFRunLoopRemoveSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
    CFRelease(source);
    CFRelease(tap);
    tap = nullptr;
  }
  if (deliver) {
    napi_release_threadsafe_function(deliver, napi_tsfn_abort);
    deliver = nullptr;
  }
  window = nil;
  gestureOwned = false;
}

// A click-through window is skipped by AppKit hit testing. If the same
// window receives a click with and without the overlay in the stack, then
// nothing interactive is covering it (including the transparent Dock layer).
bool unobscured(NSPoint cocoaPoint) {
  const NSInteger front = [NSWindow windowNumberAtPoint:cocoaPoint belowWindowWithWindowNumber:0];
  return front == window.windowNumber ||
    front == [NSWindow windowNumberAtPoint:cocoaPoint belowWindowWithWindowNumber:window.windowNumber];
}

CGEventRef scroll(CGEventTapProxy, CGEventType type, CGEventRef event, void *) {
  if (type == kCGEventTapDisabledByTimeout || type == kCGEventTapDisabledByUserInput) {
    gestureOwned = false;
    if (tap) CGEventTapEnable(tap, true);
    return event;
  }
  if (type != kCGEventScrollWheel || !window.visible || window.miniaturized || !window.onActiveSpace)
    return event;

  NSEvent *wheel = [NSEvent eventWithCGEvent:event];
  const NSEventPhase phase = wheel.phase, momentum = wheel.momentumPhase;
  bool detent = phase == NSEventPhaseNone && momentum == NSEventPhaseNone;
  if (detent || (phase & (NSEventPhaseMayBegin | NSEventPhaseBegan))) {
    CGPoint screenPoint = CGEventGetLocation(event);
    // Quartz starts at the top of the primary display. AppKit starts at its bottom.
    NSPoint cocoa = NSMakePoint(screenPoint.x, CGDisplayBounds(CGMainDisplayID()).size.height - screenPoint.y);
    NSPoint local = [window convertPointFromScreen:cocoa];
    NSRect content = [window contentRectForFrameRect:window.frame];
    CGPoint point = CGPointMake(local.x, content.size.height - local.y);
    gestureOwned = CGRectContainsPoint(editor, point) && unobscured(cocoa);
    anchor = CGPointMake(point.x - editor.origin.x, point.y - editor.origin.y);
  }
  bool owned = gestureOwned;
  if (detent || (phase & NSEventPhaseCancelled) || (momentum & (NSEventPhaseEnded | NSEventPhaseCancelled)))
    gestureOwned = false;
  if (!owned) return event;

  // AppKit reports precise trackpad deltas in points and mouse detents in lines.
  double scale = wheel.hasPreciseScrollingDeltas ? -1 : -40;
  if (wheel.scrollingDeltaX || wheel.scrollingDeltaY) {
    auto payload = std::make_unique<Wheel>(Wheel{anchor.x, anchor.y,
      scale * wheel.scrollingDeltaX, scale * wheel.scrollingDeltaY});
    if (napi_call_threadsafe_function(deliver, payload.get(), napi_tsfn_nonblocking) != napi_ok) {
      gestureOwned = false;
      return event;
    }
    payload.release();
  }
  return nullptr;
}

void sendWheel(napi_env env, napi_value callback, void *, void *data) {
  std::unique_ptr<Wheel> wheel(static_cast<Wheel *>(data));
  if (!env || !callback) return;
  napi_value args[4], receiver;
  napi_create_double(env, wheel->x, &args[0]);
  napi_create_double(env, wheel->y, &args[1]);
  napi_create_double(env, wheel->dx, &args[2]);
  napi_create_double(env, wheel->dy, &args[3]);
  napi_get_undefined(env, &receiver);
  napi_call_function(env, receiver, callback, 4, args, nullptr);
}

napi_value start(napi_env env, napi_callback_info info) {
  stop();
  size_t argc = 6, bytes = 0;
  napi_value args[6], result;
  void *handle = nullptr;
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);
  if (argc != 6 || napi_get_buffer_info(env, args[0], &handle, &bytes) != napi_ok || bytes != sizeof(void *)) {
    napi_throw_type_error(env, nullptr, "Expected native window handle, view bounds and wheel callback");
    return nullptr;
  }
  NSView *view = (__bridge NSView *)(*static_cast<void **>(handle));
  window = view.window;
  double rect[4];
  for (int i = 0; i < 4; ++i) {
    if (napi_get_value_double(env, args[i + 1], &rect[i]) != napi_ok) {
      napi_throw_type_error(env, nullptr, "Expected numeric view bounds");
      return nullptr;
    }
  }
  editor = CGRectMake(rect[0], rect[1], rect[2], rect[3]);
  if (window && !CGRectIsEmpty(editor)) {
    napi_value name;
    napi_create_string_utf8(env, "CoderPad scroll", NAPI_AUTO_LENGTH, &name);
    if (napi_create_threadsafe_function(env, args[5], nullptr, name, 0, 1, nullptr, nullptr,
                                        nullptr, sendWheel, &deliver) == napi_ok) {
      tap = CGEventTapCreate(kCGSessionEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault,
                             CGEventMaskBit(kCGEventScrollWheel), scroll, nullptr);
    }
    if (tap) {
      source = CFMachPortCreateRunLoopSource(nullptr, tap, 0);
      CFRunLoopAddSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
      CGEventTapEnable(tap, true);
    }
  }
  if (!tap) stop();
  napi_get_boolean(env, tap != nullptr, &result);
  return result;
}

napi_value disable(napi_env, napi_callback_info) { stop(); return nullptr; }
napi_value init(napi_env env, napi_value exports) {
  napi_property_descriptor methods[] = {
    {"start", nullptr, start, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"stop", nullptr, disable, nullptr, nullptr, nullptr, napi_default, nullptr}
  };
  napi_define_properties(env, exports, 2, methods);
  napi_add_env_cleanup_hook(env, [](void *) { stop(); }, nullptr);
  return exports;
}
}
NAPI_MODULE(coderpad_scroll, init)
