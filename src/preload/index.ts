import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Custom APIs for renderer
const api = {
  // 如果未来需要从渲染进程控制窗口，可以在这里添加 IPC 通信方法
  // 目前所有快捷键都在主进程处理，渲染进程无需额外 API
  
  // 获取平台信息，用于显示正确的快捷键说明
  getPlatform: () => process.platform,
  
  getScreenShareVisible: (): Promise<boolean> => ipcRenderer.invoke('screen-share:get-visible'),
  setScreenShareVisible: (visible: boolean): Promise<boolean> => ipcRenderer.invoke('screen-share:set-visible', visible),
  getMouseThroughShortcut: (): Promise<string | null> => ipcRenderer.invoke('get-mouse-through-shortcut'),
  getMouseThroughMode: (): Promise<boolean> => ipcRenderer.invoke('get-mouse-through-mode'),
  onMouseThroughModeChanged: (callback: (enabled: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, enabled: boolean) => callback(enabled)
    ipcRenderer.on('mouse-through-mode-changed', listener)
    return () => { ipcRenderer.off('mouse-through-mode-changed', listener) }
  },

  getScrollStatus: () => ipcRenderer.invoke('get-coderpad-scroll-status'),
  onScrollStatusChanged: (callback: (status: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: string) => callback(status)
    ipcRenderer.on('coderpad-scroll-status', listener)
    return () => { ipcRenderer.off('coderpad-scroll-status', listener) }
  },
  openScrollSettings: () => ipcRenderer.invoke('open-coderpad-scroll-settings'),

  // 检查是否是开发环境
  isDev: () => process.env.NODE_ENV === 'development',
  
  // 透明度控制 API
  getOpacity: (): Promise<number> => {
    return ipcRenderer.invoke('get-opacity')
  },
  
  setOpacity: (opacity: number): Promise<number> => {
    return ipcRenderer.invoke('set-opacity', opacity)
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
