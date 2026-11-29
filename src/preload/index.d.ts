import { ElectronAPI } from '@electron-toolkit/preload'

interface API {
  getPlatform: () => string
  getScreenShareVisible: () => Promise<boolean>
  setScreenShareVisible: (visible: boolean) => Promise<boolean>
  getMouseThroughShortcut: () => Promise<string | null>
  getMouseThroughMode: () => Promise<boolean>
  onMouseThroughModeChanged: (callback: (enabled: boolean) => void) => () => void
  getScrollStatus: () => Promise<string>
  onScrollStatusChanged: (callback: (status: string) => void) => () => void
  openScrollSettings: () => Promise<void>
  isDev: () => boolean
  getOpacity: () => Promise<number>
  setOpacity: (opacity: number) => Promise<number>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: API
  }
}
