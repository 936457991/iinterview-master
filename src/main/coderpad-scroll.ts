import { type BaseWindow, type WebContentsView, systemPreferences } from 'electron'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { startWindowsWheel } from './windows-wheel'

type ScrollWindow = BaseWindow & { webContents: Electron.WebContents }
type ScrollStatus = 'idle' | 'ready' | 'permission' | 'unavailable'
interface MacWheel {
  start(
    handle: Buffer,
    x: number,
    y: number,
    width: number,
    height: number,
    callback: (x: number, y: number, dx: number, dy: number) => void
  ): boolean
  stop(): void
}

let native: MacWheel | undefined
let windowsWheel: ReturnType<typeof startWindowsWheel> | undefined
let session: { contents: Electron.WebContents; bounds: Electron.Rectangle } | undefined
let status: ScrollStatus = 'idle'

export const getScrollStatus = (): ScrollStatus => status

function publish(win: ScrollWindow | null, next: ScrollStatus): void {
  if (status === next) return
  status = next
  if (win && !win.isDestroyed()) win.webContents.send('coderpad-scroll-status', next)
}

function stop(): void {
  const previous = session
  session = undefined
  windowsWheel?.stop()
  windowsWheel = undefined
  native?.stop()
  if (previous && !previous.contents.isDestroyed() && previous.contents.debugger.isAttached()) {
    previous.contents.debugger.detach()
  }
}

export function syncCoderPadScroll(
  win: ScrollWindow | null,
  view: WebContentsView | null,
  through: boolean
): void {
  const mac = process.platform === 'darwin'
  if (!mac && process.platform !== 'win32') return
  const wc = view?.webContents
  const url = wc && !wc.isDestroyed() ? URL.parse(wc.getURL()) : null
  const eligible =
    win &&
    !win.isDestroyed() &&
    win.isVisible() &&
    !win.isMinimized() &&
    wc &&
    url?.protocol === 'https:' &&
    /(^|\.)coderpad\.io$/.test(url.hostname) &&
    !wc.isLoadingMainFrame()
  if (!eligible || !through) {
    stop()
    if (
      !mac ||
      !eligible ||
      status !== 'permission' ||
      systemPreferences.isTrustedAccessibilityClient(false)
    )
      publish(win, 'idle')
    return
  }
  if (mac && status === 'permission' && !systemPreferences.isTrustedAccessibilityClient(false))
    return
  const bounds = view!.getBounds()
  if (!bounds.width || !bounds.height) {
    stop()
    publish(win, 'idle')
    return
  }
  const prior = session?.bounds
  if (
    session?.contents === wc &&
    prior &&
    prior.x === bounds.x &&
    prior.y === bounds.y &&
    prior.width === bounds.width &&
    prior.height === bounds.height
  )
    return
  if (session?.contents === wc && windowsWheel) {
    session.bounds = bounds
    windowsWheel.updateBounds(bounds)
    return
  }
  if (status === 'unavailable') return
  stop()
  const current = { contents: wc, bounds }
  try {
    wc.debugger.attach()
    session = current
    const failed = (): void => {
      if (session !== current) return
      stop()
      publish(win, 'unavailable')
    }
    wc.debugger.once('detach', failed)
    const wheel = (x: number, y: number, deltaX: number, deltaY: number): void => {
      if (session !== current) return
      wc.debugger
        .sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY })
        .catch(failed)
    }
    if (!mac) {
      windowsWheel = startWindowsWheel(
        win.getNativeWindowHandle(),
        bounds,
        wheel,
        () => {
          if (session === current) publish(win, 'ready')
        },
        failed
      )
      return
    }

    native ??= createRequire(__filename)(join(__dirname, 'coderpad-scroll.node')) as MacWheel
    if (
      native.start(
        win.getNativeWindowHandle(),
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        wheel
      )
    ) {
      publish(win, 'ready')
      return
    }
    stop()
    publish(
      win,
      systemPreferences.isTrustedAccessibilityClient(false) ? 'unavailable' : 'permission'
    )
  } catch (error) {
    stop()
    console.warn('CoderPad wheel routing unavailable', error)
    publish(win, 'unavailable')
  }
}
