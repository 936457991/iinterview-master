import { app, type Rectangle } from 'electron'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

export function startWindowsWheel(
  handle: Buffer,
  bounds: Rectangle,
  wheel: (x: number, y: number, dx: number, dy: number) => void,
  ready: () => void,
  failed: () => void
): { updateBounds(rect: Rectangle): void; stop(): void } {
  const helper = app.isPackaged
    ? join(process.resourcesPath, 'coderpad-wheel.exe')
    : join(__dirname, '../win-wheel', process.arch, 'coderpad-wheel.exe')
  const child = spawn(helper, [handle.readBigUInt64LE().toString(16)], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const lines = createInterface({ input: child.stdout })
  let stopped = false
  const timeout = setTimeout(failed, 5000)
  lines.on('line', (line: string) => {
    if (stopped) return
    let payload: unknown
    try {
      payload = JSON.parse(line)
    } catch {
      failed()
      return
    }
    if (payload === 'ready') {
      clearTimeout(timeout)
      ready()
    } else if (Array.isArray(payload) && payload.length === 4 && payload.every(Number.isFinite)) {
      wheel(payload[0], payload[1], payload[2], payload[3])
    }
  })
  child.once('error', (error) => {
    if (!stopped) {
      console.warn('Windows wheel helper:', error.message)
      failed()
    }
  })
  child.once('exit', () => {
    if (!stopped) failed()
  })
  child.stdin.on('error', () => {
    if (!stopped) failed()
  })
  const updateBounds = (rect: Rectangle): void => {
    child.stdin.write(JSON.stringify(rect) + '\n')
  }
  updateBounds(bounds)
  return {
    updateBounds,
    stop() {
      stopped = true
      clearTimeout(timeout)
      lines.close()
      child.stdin.destroy()
      child.kill()
    }
  }
}
