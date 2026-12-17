import {
  app,
  shell,
  BaseWindow,
  type BrowserWindow,
  WebContentsView,
  ipcMain,
  globalShortcut,
  screen,
  systemPreferences
} from 'electron'
import { getScrollStatus, syncCoderPadScroll } from './coderpad-scroll'
import scrollMonaco from './scroll-monaco.js?raw'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import windowsIcon from '../../resources/icon.ico?asset&asarUnpack'

// Keep the Chromium profile used by previous releases when changing the display name.
const profile = app.commandLine.getSwitchValue('user-data-dir') || app.getPath('userData')
app.setPath('userData', profile)
app.setPath('sessionData', profile)
app.setName('InterviewHelp')

// 全局变量
type EditorWindow = BaseWindow & { webContents: Electron.WebContents }
let mainWindow: EditorWindow | null = null
let appView: WebContentsView | null = null
let externalEditorView: WebContentsView | null = null
let editorInFront = false
let externalEditorUrl: string | null = null
let externalEditorInsets = { top: 0, right: 0, bottom: 0, left: 0 }
let externalEditorBoundsKeepAliveTimer: NodeJS.Timeout | null = null
let isMouseThrough = false
let mouseThroughShortcut: string | null = null
let dockTransitionUntil = 0
let macDockVisible = true
let codeViewSelected = false

let toolbox: WebContentsView | null = null

function layoutToolbox(): void {
  if (!toolbox || !mainWindow) return
  const [width, height] = mainWindow.getContentSize()
  const panelWidth = Math.min(276, width)
  const y = externalEditorInsets.top
  const panelHeight = process.platform === 'darwin' ? 268 : 228
  toolbox.setBounds({
    x: width - panelWidth,
    y,
    width: panelWidth,
    height: Math.max(0, Math.min(panelHeight, height - y - externalEditorInsets.bottom))
  })
}

function closeToolbox(): void {
  if (!toolbox) return
  const panel = toolbox
  toolbox = null
  mainWindow?.contentView.removeChildView(panel)
  panel.webContents.close()
  mainWindow?.webContents.send('toolbox:changed', false)
}

function closeOnEscape(event: Electron.Event, input: Electron.Input): void {
  if (toolbox && input.type === 'keyDown' && input.key === 'Escape') {
    event.preventDefault()
    closeToolbox()
    mainWindow?.webContents.focus()
  }
}

async function openToolbox(): Promise<void> {
  if (!mainWindow || !externalEditorView || isMouseThrough || toolbox) return
  const panel = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true
    }
  })
  toolbox = panel
  panel.setVisible(false)
  panel.setBorderRadius(10)
  mainWindow.contentView.addChildView(panel)
  layoutToolbox()
  mainWindow.webContents.send('toolbox:changed', true)
  panel.webContents.on('before-input-event', closeOnEscape)
  panel.webContents.on('will-navigate', (event) => event.preventDefault())
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    if (is.dev && process.env.ELECTRON_RENDERER_URL) {
      await panel.webContents.loadURL(new URL('#toolbox', process.env.ELECTRON_RENDERER_URL).href)
    } else {
      await panel.webContents.loadFile(join(__dirname, '../renderer/index.html'), {
        hash: 'toolbox'
      })
    }
    if (toolbox === panel) {
      panel.setVisible(true)
      panel.webContents.focus()
    }
  } catch (error) {
    if (toolbox === panel) {
      closeToolbox()
      console.warn('Unable to open toolbox', error)
    }
  }
}

// Hiding the native view during navigation can give CoderPad a zero-size
// viewport. Keep it laid out behind the workspace until the overlay closes.
function setEditorInFront(front: boolean): void {
  if (!mainWindow || !appView || !externalEditorView || front === editorInFront) return
  editorInFront = front
  mainWindow.contentView.addChildView(front ? externalEditorView : appView)
  if (toolbox) mainWindow.contentView.addChildView(toolbox)
  syncExternalScroll()
}

function syncExternalScroll(): void {
  const editor = codeViewSelected && editorInFront ? externalEditorView : null
  syncCoderPadScroll(mainWindow, editor, isMouseThrough)
}

const MOVE_STEP = 50
const SIZE_STEP = 50
function updateExternalEditorBounds(): void {
  if (!mainWindow || !externalEditorView) return
  const { top, right, bottom, left } = externalEditorInsets
  // 用 getContentSize() 避免部分平台/缩放场景下 getContentBounds() 造成的边界偏差（可能导致工具条被 BrowserView 覆盖）
  const [contentWidth, contentHeight] = mainWindow.getContentSize()
  const safeTop = Math.max(0, Math.min(top ?? 0, contentHeight))
  const safeBottom = Math.max(0, Math.min(bottom ?? 0, contentHeight - safeTop))
  const safeLeft = Math.max(0, Math.min(left ?? 0, contentWidth))
  const safeRight = Math.max(0, Math.min(right ?? 0, contentWidth - safeLeft))
  externalEditorView.setBounds({
    x: safeLeft,
    y: safeTop,
    width: Math.max(0, contentWidth - safeLeft - safeRight),
    height: Math.max(0, contentHeight - safeTop - safeBottom)
  })
  layoutToolbox()
  syncExternalScroll()
}

function resetWebContentsZoom(wc: Electron.WebContents): void {
  if (wc.isDestroyed()) return
  try {
    wc.setZoomFactor(1)
    wc.setZoomLevel(0)
    void wc.setVisualZoomLevelLimits(1, 1).catch(() => {})
  } catch (error) {
    console.warn('Could not reset view zoom', error)
  }
}

function setMacDockVisibility(visible: boolean): void {
  if (macDockVisible === visible) return
  macDockVisible = visible
  app.setActivationPolicy(visible ? 'regular' : 'accessory')
  app.dock?.setIcon(icon)
}

function syncAppIcon(win: EditorWindow): void {
  const hidden = isMouseThrough || win.isContentProtected()
  if (process.platform === 'darwin' && macDockVisible === hidden) {
    const wasVisible = win.isVisible() && !win.isMinimized()
    dockTransitionUntil = wasVisible ? Date.now() + 1500 : 0
    setMacDockVisibility(!hidden)
    if (wasVisible) win.showInactive()
  } else if (process.platform === 'win32') {
    win.setSkipTaskbar(hidden)
  }
}

function getScreenShareWindow(event: Electron.IpcMainInvokeEvent): EditorWindow {
  if (
    !mainWindow ||
    (event.sender !== mainWindow.webContents && event.sender !== toolbox?.webContents) ||
    event.senderFrame !== event.sender.mainFrame
  ) {
    throw new Error('Only the main application window can control screen sharing')
  }
  return mainWindow
}

const titleBars = {
  light: { height: 32, color: '#f6f9fd', symbolColor: '#172441' },
  dark: { height: 32, color: '#141922', symbolColor: '#ecf1f8' }
}

// The renderer and external editor outlive the native window when macOS needs
// a fresh shareable window. Their document, focus and session stay in memory.
function attachWindow(
  view: WebContentsView,
  protectedContent: boolean,
  previous?: EditorWindow
): EditorWindow {
  const win = Object.assign(
    new BaseWindow({
      width: 900,
      height: 670,
      ...previous?.getNormalBounds(),
      title: previous?.getTitle() ?? app.getName(),
      show: false,
      autoHideMenuBar: true,
      ...(process.platform === 'darwin' || process.platform === 'win32'
        ? { titleBarStyle: 'hidden' as const }
        : {}),
      ...(process.platform === 'win32'
        ? {
            titleBarOverlay: titleBars.light
          }
        : {}),
      alwaysOnTop: previous?.isAlwaysOnTop() ?? true,
      ...(process.platform !== 'darwin'
        ? { icon: process.platform === 'win32' ? windowsIcon : icon }
        : {})
    }),
    { webContents: view.webContents }
  )
  win.setContentProtection(protectedContent)
  if (previous) {
    win.setOpacity(previous.getOpacity())
    win.setIgnoreMouseEvents(isMouseThrough)
    syncCoderPadScroll(previous, null, false)
  }
  if (process.platform === 'win32') win.setAlwaysOnTop(true, 'screen-saver')
  const focusedView = externalEditorView?.webContents.isFocused() ? externalEditorView : view
  const wasFocused = previous?.isFocused() ?? true
  const wasVisible = previous?.isVisible() ?? true
  win.contentView.addChildView(view)
  if (externalEditorView) win.contentView.addChildView(externalEditorView, editorInFront ? 1 : 0)
  if (toolbox) win.contentView.addChildView(toolbox)
  mainWindow = win

  const layout = (): void => {
    if (mainWindow !== win) return
    const [width, height] = win.getContentSize()
    view.setBounds({ x: 0, y: 0, width, height })
    updateExternalEditorBounds()
  }
  win.on('resize', layout)
  win.on('maximize', layout)
  win.on('unmaximize', layout)
  win.on('restore', layout)
  win.on('focus', layout)
  win.on('show', layout)
  win.on('move', layout)
  win.on('hide', () => {
    if (mainWindow !== win) return
    if (Date.now() < dockTransitionUntil && !win.isMinimized()) win.showInactive()
    syncExternalScroll()
  })
  win.on('minimize', syncExternalScroll)
  win.on('closed', () => {
    if (mainWindow !== win) return
    toolbox?.webContents.close()
    toolbox = null
    mainWindow = null
    codeViewSelected = false
    syncCoderPadScroll(null, null, false)
    if (externalEditorBoundsKeepAliveTimer) clearInterval(externalEditorBoundsKeepAliveTimer)
    externalEditorBoundsKeepAliveTimer = null
    externalEditorView?.webContents.close()
    externalEditorView = null
    editorInFront = false
    externalEditorUrl = null
    appView = null
    view.webContents.close()
    dockTransitionUntil = 0
    if (process.platform === 'darwin') setMacDockVisibility(true)
    isMouseThrough = false
  })
  layout()
  syncAppIcon(win)
  if (previous?.isMaximized()) win.maximize()
  if (previous?.isFullScreen()) win.setFullScreen(true)
  if (wasVisible) {
    if (wasFocused) {
      win.show()
      focusedView.webContents.focus()
    } else {
      win.showInactive()
    }
  }
  if (previous?.isMinimized()) win.minimize()
  previous?.destroy()
  return win
}

function createWindow(): void {
  if (process.platform === 'darwin') app.dock?.setIcon(icon)
  appView = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false,
      nodeIntegration: false,
      contextIsolation: true
    }
  })
  const win = attachWindow(appView, true)
  // This toolkit helper uses webContents for its keyboard shortcuts.
  optimizer.watchWindowShortcuts(win as BrowserWindow)
  win.webContents.on('before-input-event', closeOnEscape)
  win.webContents.on('page-title-updated', (_event, title) => mainWindow?.setTitle(title))

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Chromium persists zoom between launches.
  const resetUiZoom = (): void => resetWebContentsZoom(win.webContents)
  win.webContents.on('did-finish-load', resetUiZoom)
  win.webContents.on('did-navigate', resetUiZoom)
  win.webContents.on('did-navigate-in-page', resetUiZoom)
  win.webContents.on('zoom-changed', resetUiZoom)

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.webContents.loadURL(process.env['ELECTRON_RENDERER_URL'])
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.webContents.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // 注册快捷键
  registerMouseThroughShortcut()
  registerGlobalShortcuts()
}

function toggleMouseThrough(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const enabled = !isMouseThrough
  if (enabled) {
    closeToolbox()
    // Chromium must dismiss native title bubbles even when the pointer stays still.
    mainWindow.webContents.sendInputEvent({ type: 'mouseLeave', x: -1, y: -1 })
    externalEditorView?.webContents.sendInputEvent({ type: 'mouseLeave', x: -1, y: -1 })
  }
  mainWindow.setIgnoreMouseEvents(enabled)
  isMouseThrough = enabled
  syncAppIcon(mainWindow)
  syncExternalScroll()
  mainWindow.webContents.send('mouse-through-mode-changed', enabled)
}

function registerMouseThroughShortcut(): void {
  const shortcuts =
    process.platform === 'win32'
      ? ['Control+Alt+X', 'Control+Alt+Shift+X']
      : ['CommandOrControl+Alt+X']
  mouseThroughShortcut =
    shortcuts.find((key) => globalShortcut.register(key, toggleMouseThrough)) ?? null
  if (mouseThroughShortcut !== shortcuts[0]) {
    console.warn(
      'Click-through hotkey registration failed for',
      shortcuts[0],
      'active:',
      mouseThroughShortcut
    )
  }
}

// 注册全局快捷键
function registerGlobalShortcuts(): void {
  try {
    const executeInActiveWebContents = (js: string): void => {
      const wc = externalEditorView?.webContents ?? mainWindow?.webContents
      if (!wc) return
      wc.executeJavaScript(js).catch(() => {})
    }

    // Cmd + B: 显示/隐藏窗口
    globalShortcut.register('CommandOrControl+B', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) {
          dockTransitionUntil = 0
          mainWindow.hide()
        } else {
          mainWindow.show()
          mainWindow.focus()
        }
      }
    })

    // Cmd + [: 降低透明度（更透明）
    globalShortcut.register('CommandOrControl+[', () => {
      if (mainWindow) {
        const currentOpacity = mainWindow.getOpacity()
        const newOpacity = Math.max(0.1, currentOpacity - 0.1)
        mainWindow.setOpacity(newOpacity)
      }
    })

    // Cmd + ]: 提高透明度（更不透明）
    globalShortcut.register('CommandOrControl+]', () => {
      if (mainWindow) {
        const currentOpacity = mainWindow.getOpacity()
        const newOpacity = Math.min(1.0, currentOpacity + 0.1)
        mainWindow.setOpacity(newOpacity)
      }
    })

    // 窗口移动快捷键
    // Cmd + ↑: 向上移动
    globalShortcut.register('CommandOrControl+Up', () => {
      if (mainWindow) {
        const [x, y] = mainWindow.getPosition()
        mainWindow.setPosition(x, Math.max(0, y - MOVE_STEP))
      }
    })

    // Cmd + ↓: 向下移动
    globalShortcut.register('CommandOrControl+Down', () => {
      if (mainWindow) {
        const [x, y] = mainWindow.getPosition()
        const display = screen.getPrimaryDisplay()
        const maxY = display.workAreaSize.height - mainWindow.getBounds().height
        mainWindow.setPosition(x, Math.min(maxY, y + MOVE_STEP))
      }
    })

    // Cmd + ←: 向左移动
    globalShortcut.register('CommandOrControl+Left', () => {
      if (mainWindow) {
        const [x, y] = mainWindow.getPosition()
        mainWindow.setPosition(Math.max(0, x - MOVE_STEP), y)
      }
    })

    // Cmd + →: 向右移动
    globalShortcut.register('CommandOrControl+Right', () => {
      if (mainWindow) {
        const [x, y] = mainWindow.getPosition()
        const display = screen.getPrimaryDisplay()
        const maxX = display.workAreaSize.width - mainWindow.getBounds().width
        mainWindow.setPosition(Math.min(maxX, x + MOVE_STEP), y)
      }
    })

    // 窗口大小调整快捷键
    // Cmd + Option + ↑: 增加高度
    globalShortcut.register('CommandOrControl+Alt+Up', () => {
      if (mainWindow) {
        const [width, height] = mainWindow.getSize()
        const display = screen.getPrimaryDisplay()
        const maxHeight = display.workAreaSize.height
        const newHeight = Math.min(maxHeight, height + SIZE_STEP)
        mainWindow.setSize(width, newHeight)
      }
    })

    // Cmd + Option + ↓: 减少高度
    globalShortcut.register('CommandOrControl+Alt+Down', () => {
      if (mainWindow) {
        const [width, height] = mainWindow.getSize()
        const newHeight = Math.max(200, height - SIZE_STEP)
        mainWindow.setSize(width, newHeight)
      }
    })

    // Cmd + Option + ←: 减少宽度
    globalShortcut.register('CommandOrControl+Alt+Left', () => {
      if (mainWindow) {
        const [width, height] = mainWindow.getSize()
        const newWidth = Math.max(300, width - SIZE_STEP)
        mainWindow.setSize(newWidth, height)
      }
    })

    // Cmd + Option + →: 增加宽度
    globalShortcut.register('CommandOrControl+Alt+Right', () => {
      if (mainWindow) {
        const [width, height] = mainWindow.getSize()
        const display = screen.getPrimaryDisplay()
        const maxWidth = display.workAreaSize.width
        const newWidth = Math.min(maxWidth, width + SIZE_STEP)
        mainWindow.setSize(newWidth, height)
      }
    })

    // Cmd + Option + T: 切换窗口置顶状态
    globalShortcut.register('CommandOrControl+Alt+T', () => {
      if (mainWindow) {
        const isCurrentlyOnTop = mainWindow.isAlwaysOnTop()
        const newState = !isCurrentlyOnTop

        // Windows 平台使用 screen-saver 级别确保真正置顶
        if (process.platform === 'win32') {
          mainWindow.setAlwaysOnTop(newState, newState ? 'screen-saver' : 'normal')
        } else {
          mainWindow.setAlwaysOnTop(newState)
        }
      }
    })

    // 键盘滚动快捷键 - 基础滚动（增大滚动量以提高响应性）
    const SCROLL_AMOUNT = 150 // 从 50 增加到 150
    const FAST_SCROLL_AMOUNT = 500 // 从 200 增加到 500

    const wheelScrollActive = (deltaX: number, deltaY: number): void => {
      if (externalEditorView) {
        try {
          const { width, height } = externalEditorView.getBounds()
          externalEditorView.webContents.focus()
          externalEditorView.webContents.sendInputEvent({
            type: 'mouseWheel',
            x: Math.floor(width / 2),
            y: Math.floor(height / 2),
            deltaX,
            deltaY,
            canScroll: true
          })
          return
        } catch {
          // A navigating view can reject native input. Fall back to window.scrollBy below.
        }
      }
      // fallback: 走渲染层 JS 滚动
      executeInActiveWebContents(`
        window.scrollBy(${deltaX}, ${deltaY})
      `)
    }

    for (const [prefix, distance] of [
      ['CommandOrControl+Shift', SCROLL_AMOUNT],
      ['CommandOrControl+Alt+Shift', FAST_SCROLL_AMOUNT]
    ] as const) {
      for (const [key, x, y] of [
        ['Up', 0, -distance],
        ['Down', 0, distance],
        ['Left', -distance, 0],
        ['Right', distance, 0]
      ] as const) {
        globalShortcut.register(`${prefix}+${key}`, () => wheelScrollActive(x, y))
      }
    }
    for (const [key, scroll] of Object.entries({
      Home: 'window.scrollTo(0, 0)',
      End: 'window.scrollTo(0, document.body.scrollHeight)',
      PageUp: 'window.scrollBy(0, -window.innerHeight * 0.8)',
      PageDown: 'window.scrollBy(0, window.innerHeight * 0.8)'
    })) {
      globalShortcut.register(`CommandOrControl+Shift+${key}`, () =>
        executeInActiveWebContents(scroll)
      )
    }
  } catch (error) {
    console.error('注册快捷键失败:', error)
  }
}

// Windows assigns each system-wide hotkey to a single process.
const primaryInstance = process.platform !== 'win32' || app.requestSingleInstanceLock()
if (!primaryInstance) app.quit()
if (process.platform === 'win32' && primaryInstance) {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    if (isMouseThrough) mainWindow.showInactive()
    else {
      mainWindow.show()
      mainWindow.focus()
    }
  })
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  if (!primaryInstance) return
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.ProgramHelp.app')

  // IPC handlers
  ipcMain.handle('titlebar:theme', (event, mode: unknown) => {
    if (
      process.platform !== 'win32' ||
      !mainWindow ||
      event.sender !== mainWindow.webContents ||
      event.senderFrame !== event.sender.mainFrame
    )
      return
    mainWindow.setTitleBarOverlay(mode === 'dark' ? titleBars.dark : titleBars.light)
  })

  // The native editor would cover both the loading screen and the edit dialog.
  ipcMain.handle(
    'external-editor:visibility',
    (event, { url, visible, editing }: { url: string; visible: boolean; editing: boolean }) => {
      if (
        event.sender !== appView?.webContents ||
        event.senderFrame !== event.sender.mainFrame ||
        url !== externalEditorUrl
      )
        return
      if (editing) {
        closeToolbox()
        appView.webContents.focus()
      }
      setEditorInFront(visible && !editing)
    }
  )

  ipcMain.handle('toolbox:toggle', (event) => {
    if (event.sender !== appView?.webContents || event.senderFrame !== event.sender.mainFrame)
      return
    if (toolbox) return closeToolbox()
    else return openToolbox()
  })
  ipcMain.handle('toolbox:close', (event) => {
    if (event.sender === toolbox?.webContents) {
      closeToolbox()
      mainWindow?.webContents.focus()
    }
  })
  ipcMain.handle('external-editor:hover-point', (event) => {
    if (
      !isMouseThrough ||
      !mainWindow?.isVisible() ||
      mainWindow.isMinimized() ||
      !editorInFront ||
      event.sender !== appView?.webContents ||
      event.senderFrame !== event.sender.mainFrame
    )
      return null
    const cursor = screen.getCursorScreenPoint()
    const content = mainWindow.getContentBounds()
    const view = appView.getBounds()
    const x = cursor.x - content.x - view.x
    const y = cursor.y - content.y - view.y
    if (
      x < 0 ||
      x >= view.width ||
      y < view.height - externalEditorInsets.bottom ||
      y >= view.height
    )
      return null
    const zoom = appView.webContents.getZoomFactor()
    return { x: x / zoom, y: y / zoom }
  })
  ipcMain.handle('external-editor:scroll', async (event, action: unknown) => {
    if (
      event.sender !== appView?.webContents ||
      event.senderFrame !== event.sender.mainFrame ||
      !mainWindow?.isVisible() ||
      mainWindow.isMinimized() ||
      !editorInFront ||
      !externalEditorView ||
      (action !== 'top' && action !== 'up' && action !== 'down')
    )
      return

    if (codeViewSelected) {
      const contents = externalEditorView.webContents
      const run = `(${scrollMonaco})(${JSON.stringify(action)})`
      const url = contents.getURL()
      const coderpad = /(^|\.)coderpad\.io$/.test(URL.parse(url)?.hostname ?? '')
      const active = (): boolean =>
        !contents.isDestroyed() &&
        externalEditorView?.webContents === contents &&
        codeViewSelected &&
        contents.getURL() === url &&
        mainWindow !== null &&
        mainWindow.isVisible() &&
        !mainWindow.isMinimized()
      // During startup the measurement editor can appear before the real code pane.
      for (let attempt = 0; attempt < (coderpad ? 4 : 1); attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 350))
        if (!active()) return
        for (const frame of contents.mainFrame.framesInSubtree) {
          const result = await frame.executeJavaScript(run).catch(() => false)
          if (!active()) return
          if (!result) continue
          if (coderpad && frame === contents.mainFrame && typeof result === 'object') {
            const { x, y, height } = result as Electron.Point & { height: number }
            const bounds = externalEditorView.getBounds()
            if (
              ![x, y, height].every(Number.isFinite) ||
              x < 0 ||
              y < 0 ||
              x >= bounds.width ||
              y >= bounds.height ||
              height <= 0
            )
              return
            // Monaco reads wheelTicksY even when Electron supplies precise pixel deltas.
            const step = Math.round(Math.min(height, bounds.height) * 0.8)
            const deltaY = action === 'top' ? 100000000 : action === 'down' ? -step : step
            contents.sendInputEvent({
              type: 'mouseWheel',
              x,
              y,
              deltaX: 0,
              deltaY,
              wheelTicksY: deltaY / 50,
              hasPreciseScrollingDeltas: true,
              canScroll: true
            })
          }
          return
        }
      }
      if (coderpad) return
    }

    await externalEditorView.webContents.executeJavaScript(`(() => {
      const action = ${JSON.stringify(action)};
      const root = document.scrollingElement;
      let target = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      while (target && target !== root) {
        const scrollable = /^(auto|scroll|overlay)$/.test(getComputedStyle(target).overflowY);
        if (scrollable && target.scrollHeight > target.clientHeight) break;
        target = target.parentElement;
      }
      const scroller = target || root;
      if (!scroller) return;
      if (action === 'top') scroller.scrollTo({ top: 0 });
      else scroller.scrollBy({ top: scroller.clientHeight * (action === 'up' ? -0.8 : 0.8) });
    })()`)
  })

  // 外部编辑器（共享代码链接）嵌入：主进程创建 BrowserView 加载 URL，避免 iframe 被 X-Frame-Options/CSP 阻止
  ipcMain.handle(
    'external-editor:set',
    async (
      _event,
      payload: {
        url: string
        viewMode?: string
        topOffset?: number
        top?: number
        right?: number
        bottom?: number
        left?: number
      }
    ) => {
      if (!mainWindow) return false
      const url = payload?.url
      if (!url || typeof url !== 'string') return false

      codeViewSelected = payload.viewMode === 'code'
      // 只要 URL 不变，就不要重建 BrowserView（避免“工具箱/参数变化导致页面刷新”）
      if (!externalEditorView) {
        externalEditorView = new WebContentsView({
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
          }
        })
        mainWindow.contentView.addChildView(externalEditorView, 0)
        const contents = externalEditorView.webContents
        const resetZoom = (): void => resetWebContentsZoom(contents)
        contents.on('before-input-event', closeOnEscape)
        contents.on('did-start-loading', () => syncCoderPadScroll(mainWindow, null, false))
        contents.on('did-stop-loading', syncExternalScroll)
        contents.on('render-process-gone', () => syncCoderPadScroll(mainWindow, null, false))
        contents.on('did-finish-load', resetZoom)
        contents.on('did-navigate', resetZoom)
        contents.on('zoom-changed', resetZoom)
        contents.setWindowOpenHandler((details) => {
          shell.openExternal(details.url)
          return { action: 'deny' }
        })
      }

      setEditorInFront(false)
      // 兼容旧字段 topOffset，同时支持四边 insets
      externalEditorInsets = {
        top: payload?.top ?? payload?.topOffset ?? 0,
        right: payload?.right ?? 0,
        bottom: payload?.bottom ?? 0,
        left: payload?.left ?? 0
      }
      updateExternalEditorBounds()

      // 主进程兜底：定时校正 BrowserView bounds，避免长时间运行后出现漂移覆盖工具条（表现为顶部“紫色一条线”）
      if (!externalEditorBoundsKeepAliveTimer) {
        externalEditorBoundsKeepAliveTimer = setInterval(() => {
          try {
            if (mainWindow && externalEditorView) updateExternalEditorBounds()
          } catch (error) {
            console.warn('Could not refresh editor bounds', error)
          }
        }, 2000)
      }

      resetWebContentsZoom(externalEditorView.webContents)

      if (externalEditorUrl !== url) {
        closeToolbox()
        externalEditorUrl = url
        await externalEditorView.webContents.loadURL(url)
      }
      return true
    }
  )

  ipcMain.handle(
    'external-editor:toolbar-height',
    (event, { url, top, bottom }: { url: string; top: number; bottom?: number }) => {
      if (
        event.sender !== mainWindow?.webContents ||
        url !== externalEditorUrl ||
        !Number.isFinite(top)
      )
        return
      if (typeof bottom === 'number' && Number.isFinite(bottom))
        externalEditorInsets.bottom = Math.max(0, Math.ceil(bottom))
      externalEditorInsets.top = Math.max(0, Math.ceil(top))
      updateExternalEditorBounds()
    }
  )

  ipcMain.handle('external-editor:clear', async () => {
    closeToolbox()
    codeViewSelected = false
    syncExternalScroll()
    const editor = externalEditorView
    externalEditorView = null
    editorInFront = false
    externalEditorInsets = { top: 0, right: 0, bottom: 0, left: 0 }
    externalEditorUrl = null
    if (externalEditorBoundsKeepAliveTimer) {
      clearInterval(externalEditorBoundsKeepAliveTimer)
      externalEditorBoundsKeepAliveTimer = null
    }
    if (editor) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(editor)
      if (!editor.webContents.isDestroyed()) editor.webContents.close()
    }
    return true
  })

  ipcMain.handle('get-coderpad-scroll-status', getScrollStatus)
  ipcMain.handle('open-coderpad-scroll-settings', async (event) => {
    if (
      process.platform !== 'darwin' ||
      (event.sender !== mainWindow?.webContents && event.sender !== toolbox?.webContents)
    )
      return
    if (getScrollStatus() === 'permission') systemPreferences.isTrustedAccessibilityClient(true)
    await shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
    )
  })

  // 获取当前穿透模式状态
  ipcMain.handle('get-mouse-through-shortcut', () => mouseThroughShortcut)
  ipcMain.handle('get-mouse-through-mode', () => isMouseThrough)

  ipcMain.handle(
    'screen-share:get-visible',
    (event) => !getScreenShareWindow(event).isContentProtected()
  )
  ipcMain.handle('screen-share:set-visible', (event, visible: boolean) => {
    const win = getScreenShareWindow(event)
    if (typeof visible !== 'boolean') throw new TypeError('Expected a boolean')
    if (visible === !win.isContentProtected()) return visible
    // AppKit can leave sharingType stuck at .none after attempting to clear it.
    // Move the live views to a fresh, shareable NSWindow in that direction only.
    const active =
      process.platform === 'darwin' && visible && appView ? attachWindow(appView, false, win) : win
    if (active === win) active.setContentProtection(!visible)
    if (active.isContentProtected() === visible)
      throw new Error('Unable to change window capture protection')
    if (active === win) syncAppIcon(active)
    return visible
  })

  // 透明度相关 IPC 处理器
  ipcMain.handle('get-opacity', () => mainWindow?.getOpacity() ?? 1)

  ipcMain.handle('set-opacity', (_event, opacity: number) => {
    if (mainWindow) {
      const clampedOpacity = Math.max(0.1, Math.min(1.0, opacity))
      mainWindow.setOpacity(clampedOpacity)
      return clampedOpacity
    }
    return 1.0
  })

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (!mainWindow) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  // 清理全局快捷键
  globalShortcut.unregisterAll()

  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// 应用退出前清理快捷键
app.on('before-quit', () => {
  codeViewSelected = false
  syncExternalScroll()
  globalShortcut.unregisterAll()
})
