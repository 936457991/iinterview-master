import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  getPlatform: () => process.platform,
  getScreenShareVisible: (): Promise<boolean> => ipcRenderer.invoke('screen-share:get-visible'),
  setScreenShareVisible: (visible: boolean): Promise<boolean> =>
    ipcRenderer.invoke('screen-share:set-visible', visible),
  getMouseThroughShortcut: (): Promise<string | null> =>
    ipcRenderer.invoke('get-mouse-through-shortcut'),
  getMouseThroughMode: (): Promise<boolean> => ipcRenderer.invoke('get-mouse-through-mode'),
  onMouseThroughModeChanged: (callback: (enabled: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, enabled: boolean): void =>
      callback(enabled)
    ipcRenderer.on('mouse-through-mode-changed', listener)
    return () => {
      ipcRenderer.off('mouse-through-mode-changed', listener)
    }
  },

  getScrollStatus: (): Promise<string> => ipcRenderer.invoke('get-coderpad-scroll-status'),
  onScrollStatusChanged: (callback: (status: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: string): void => callback(status)
    ipcRenderer.on('coderpad-scroll-status', listener)
    return () => {
      ipcRenderer.off('coderpad-scroll-status', listener)
    }
  },
  openScrollSettings: (): Promise<void> => ipcRenderer.invoke('open-coderpad-scroll-settings'),

  getOpacity: (): Promise<number> => ipcRenderer.invoke('get-opacity'),
  setOpacity: (opacity: number): Promise<number> => ipcRenderer.invoke('set-opacity', opacity)
}

contextBridge.exposeInMainWorld('electron', electronAPI)
contextBridge.exposeInMainWorld('api', api)
