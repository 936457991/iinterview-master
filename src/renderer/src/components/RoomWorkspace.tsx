import { lazy, Suspense, useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { Button, Popover, Spin } from 'antd'
import {
  ClockCircleOutlined,
  LinkOutlined,
  LogoutOutlined,
  CodeOutlined,
  FileTextOutlined,
  ExportOutlined,
  EditOutlined,
  ToolOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  VerticalAlignTopOutlined
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { roomsAPI, type RoomData } from '../services/api'
import { useAuth } from '../contexts/useAuth'
import { MouseThroughContext } from '../contexts/MouseThroughContext'
import { AppearanceSettings } from '../contexts/Appearance'
import { RoomCopyButton } from './RoomCopyButton'

const RoomEditor = lazy(() => import('./RoomEditor'))
const scrollActions = ['top', 'up', 'down'] as const
type ScrollAction = (typeof scrollActions)[number]
const scrollHoverMs = 1000

function HoverScrollControls(): React.JSX.Element[] {
  const { t } = useTranslation()
  const mouseThrough = useContext(MouseThroughContext)
  const [pending, setPending] = useState<ScrollAction | null>(null)
  const inFlight = useRef(false)

  function cancel(): void {
    setPending(null)
  }

  // Both pointer events and click-through polling feed the same hover timer.
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => {
      if (inFlight.current) return
      inFlight.current = true
      void window.electron.ipcRenderer
        .invoke('external-editor:scroll', pending)
        .catch(() => {})
        .finally(() => {
          inFlight.current = false
        })
      if (pending === 'top') cancel()
    }, scrollHoverMs)
    return () => clearInterval(timer)
  }, [pending])

  useEffect(() => {
    cancel()
    if (!mouseThrough) {
      window.addEventListener('blur', cancel)
      return () => window.removeEventListener('blur', cancel)
    }

    // A click-through window receives no DOM pointer events, including leave.
    let disposed = false
    let pollTimer: ReturnType<typeof setTimeout>
    let hovered: ScrollAction | undefined
    async function poll(): Promise<void> {
      const ipc = window.electron.ipcRenderer
      const point = await ipc.invoke('external-editor:hover-point').catch(() => null)
      if (disposed) return
      const button =
        point && document.elementFromPoint(point.x, point.y)?.closest('[data-scroll-action]')
      const action = scrollActions.find(
        (item) => item === button?.getAttribute('data-scroll-action')
      )
      if (action !== hovered) {
        hovered = action
        setPending(action ?? null)
      }
      pollTimer = setTimeout(poll, 50)
    }
    void poll()
    return () => {
      disposed = true
      clearTimeout(pollTimer)
    }
  }, [mouseThrough])

  return scrollActions.map((action) => (
    <Button
      key={action}
      type="text"
      className="hover-scroll-button"
      aria-label={t(`room.scroll.${action}`)}
      data-scroll-action={action}
      data-pending={pending === action || undefined}
      aria-description={t(action === 'top' ? 'room.scroll.hover' : 'room.scroll.repeat')}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse' || mouseThrough) return
        setPending(action)
      }}
      onPointerLeave={mouseThrough ? undefined : cancel}
      onPointerCancel={mouseThrough ? undefined : cancel}
    >
      {action === 'top' ? (
        <VerticalAlignTopOutlined />
      ) : action === 'up' ? (
        <ArrowUpOutlined />
      ) : (
        <ArrowDownOutlined />
      )}
      <span>{t(`room.scroll.${action}`)}</span>
      {pending === action && (
        <span
          className="hover-scroll-progress"
          aria-hidden="true"
          style={{
            animationDuration: `${scrollHoverMs}ms`,
            animationIterationCount: action === 'top' ? 1 : 'infinite'
          }}
        />
      )}
    </Button>
  ))
}

function usableLink(value?: string | null): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (!isElectron && url.origin === location.origin && url.pathname === location.pathname)
      return undefined
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

function lastUpdated(room: RoomData): number {
  return Date.parse(room.updatedAt || room.createdAt || '') || 0
}

const isElectron = Boolean(window.electron?.ipcRenderer)

function validCode(room: RoomData): boolean {
  return !room.coderpadExpiresAt || Date.parse(room.coderpadExpiresAt) > Date.now()
}

export default function RoomWorkspace(): React.JSX.Element {
  const { roomId } = useParams<{ roomId: string }>()
  const { t } = useTranslation()
  const { user } = useAuth()
  const [assigned, setAssigned] = useState<RoomData[] | null>(null)
  const [editing, setEditing] = useState<RoomData | null>(null)
  const [selectedId, setSelectedId] = useState(roomId)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (editing) return
    const controller = new AbortController()
    let timeout: ReturnType<typeof setTimeout>
    async function refresh(): Promise<void> {
      try {
        const { data } = await roomsAPI.getMyRooms(controller.signal)
        if (controller.signal.aborted) return
        setAssigned(
          data
            .filter((room) => room.id && (!room.status || room.status === 'normal'))
            .sort((a, b) => lastUpdated(b) - lastUpdated(a))
        )
        setFailed(false)
      } catch (error) {
        if (controller.signal.aborted) return
        if ((error as { response?: { status?: number } }).response?.status === 403) setAssigned([])
        setFailed(true)
      }
      if (!controller.signal.aborted) timeout = setTimeout(refresh, 3000)
    }
    void refresh()
    return () => {
      controller.abort()
      clearTimeout(timeout)
    }
  }, [editing])

  // Preserve original settings for editing. Only validated, unexpired links can be opened.
  const rooms = assigned?.map((room) => {
    const codeExpired = Boolean(room.coderpadUrl?.trim() && !validCode(room))
    return {
      ...room,
      editable:
        user?.role === 'admin' ||
        room.members?.some((member) => member.role === 'admin' && member.user.id === user?.id),
      codeExpired,
      coderpadUrl: codeExpired ? undefined : usableLink(room.coderpadUrl),
      systemDesignUrl: usableLink(room.systemDesignUrl)
    }
  })
  const currentRoom =
    rooms?.find((room) => room.id === selectedId) ??
    rooms?.find((room) => room.coderpadUrl || room.systemDesignUrl) ??
    rooms?.[0]
  const original = assigned?.find((room) => room.id === currentRoom?.id)

  // Expire locally even while polling is paused for the editor.
  const deadline = Math.min(
    ...(rooms?.flatMap((room) =>
      room.coderpadUrl && room.coderpadExpiresAt ? [Date.parse(room.coderpadExpiresAt)] : []
    ) ?? [])
  )
  useEffect(() => {
    if (!Number.isFinite(deadline)) return
    const timer = window.setTimeout(
      () => setAssigned((previous) => previous?.slice() ?? null),
      Math.min(2147483647, Math.max(0, deadline - Date.now()))
    )
    return () => window.clearTimeout(timer)
  }, [deadline, assigned])

  function saved(updated: RoomData): void {
    setAssigned(
      (previous) =>
        previous?.map((room) => (room.id === updated.id ? { ...room, ...updated } : room)) ?? null
    )
    setEditing(null)
  }

  const currentId =
    currentRoom?.coderpadUrl || currentRoom?.systemDesignUrl || currentRoom?.editable
      ? currentRoom.id
      : undefined
  // Keep an open editor stable when a different assignment is updated.
  useEffect(() => {
    if (currentId) setSelectedId(currentId)
  }, [currentId])

  return (
    <WorkspaceView
      key={currentRoom?.id}
      currentRoom={currentRoom}
      failed={failed}
      loading={!rooms && !failed}
      onEdit={currentRoom?.editable && original ? () => setEditing(original) : undefined}
      editing={editing}
      onClose={() => setEditing(null)}
      onSaved={saved}
    >
      {rooms && rooms.length > 1 && (
        <select
          className="workspace-selector"
          aria-label={t('room.switchWorkspace')}
          value={currentRoom?.id}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name || room.roomCode || room.id}
            </option>
          ))}
        </select>
      )}
    </WorkspaceView>
  )
}

interface WorkspaceProps {
  currentRoom?: RoomData & { codeExpired: boolean }
  loading: boolean
  failed: boolean
  onEdit?: () => void
  editing: RoomData | null
  onClose: () => void
  onSaved: (updated: RoomData) => void
}

type WorkspaceMode = 'code' | 'systemDesign'
const switchCooldownSeconds = 2
const entryCountdownSeconds = 5

// Background windows may throttle timers. Recompute from the deadline on each
// tick and as soon as the workspace becomes visible again.
function useCountdown(initialSeconds = 0): [number, (duration: number) => void] {
  const [seconds, setSeconds] = useState(initialSeconds)
  const [deadline, setDeadline] = useState(() =>
    initialSeconds ? performance.now() + initialSeconds * 1000 : 0
  )

  useEffect(() => {
    if (!deadline) return
    let timer: number
    function tick(): void {
      window.clearTimeout(timer)
      const remaining = Math.max(0, deadline - performance.now())
      const left = Math.ceil(remaining / 1000)
      setSeconds(left)
      if (left) timer = window.setTimeout(tick, Math.ceil(remaining - (left - 1) * 1000))
      else setDeadline(0)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [deadline])

  return [
    seconds,
    (duration) => {
      setDeadline(performance.now() + duration * 1000)
      setSeconds(duration)
    }
  ]
}

function WebRoomConfiguration({
  room,
  onEdit
}: {
  room: RoomData & { codeExpired: boolean }
  onEdit?: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const links = [
    { mode: 'code', url: room.coderpadUrl, icon: <CodeOutlined /> },
    { mode: 'systemDesign', url: room.systemDesignUrl, icon: <FileTextOutlined /> }
  ] as const

  return (
    <section className="web-config" aria-labelledby="config-title">
      <header>
        <div>
          <h1 id="config-title">{t('room.configuration')}</h1>
          {room.name && <p>{room.name}</p>}
        </div>
        {onEdit && (
          <Button className="edit-room" icon={<EditOutlined />} onClick={onEdit}>
            {t('room.editTitle')}
          </Button>
        )}
      </header>
      {room.description && <p className="config-description">{room.description}</p>}
      <div className="config-links">
        {links.map(({ mode, url, icon }) => {
          const code = mode === 'code'
          const expired = code && room.codeExpired
          const label = t(`room.${mode}`)
          return (
            <section key={mode} className="config-row" aria-label={label}>
              <span className="config-icon">{icon}</span>
              <div>
                <h2>{label}</h2>
                <p role="status" className={expired ? 'expired' : undefined}>
                  {url ? new URL(url).host : t(expired ? 'room.linkExpired' : 'room.linkMissing')}
                </p>
                {code &&
                  room.coderpadExpiresAt &&
                  Number.isFinite(Date.parse(room.coderpadExpiresAt)) && (
                    <p>
                      {t('room.coderpadExpiresAt')} ·{' '}
                      {new Date(room.coderpadExpiresAt).toLocaleString(i18n.language)}
                    </p>
                  )}
              </div>
              <Button
                type="primary"
                disabled={!url}
                icon={<ExportOutlined />}
                aria-label={t('room.openWorkspace', { name: label })}
                onClick={() => {
                  if (url && (!code || validCode(room))) {
                    window.open(url, '_blank', 'noopener,noreferrer')
                  }
                }}
              >
                {t('room.enterWebVersion')}
              </Button>
            </section>
          )
        })}
      </div>
    </section>
  )
}

function WorkspaceView({
  currentRoom,
  children,
  loading,
  failed,
  onEdit,
  editing,
  onClose,
  onSaved
}: React.PropsWithChildren<WorkspaceProps>): React.JSX.Element {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const [selection, setSelection] = useState<{
    mode: WorkspaceMode
    parked?: WorkspaceMode
  }>()
  const [switchSeconds, startSwitchCountdown] = useCountdown()
  const externalToolbarRef = useRef<HTMLDivElement>(null)
  const links = { code: currentRoom?.coderpadUrl, systemDesign: currentRoom?.systemDesignUrl }
  // Only auto-select a working link until the user explicitly picks a tab.
  const viewMode = selection?.mode ?? (!links.code && links.systemDesign ? 'systemDesign' : 'code')
  const designView = viewMode === 'systemDesign'
  const externalViewUrl = links[viewMode]
  const expired = !designView && currentRoom?.codeExpired
  // Keep the previous editor mounted behind a missing-link notice, preserving unsaved work.
  const editorMode = externalViewUrl ? viewMode : selection?.parked
  const editorUrl = editorMode && links[editorMode]
  const [showToolbox, setShowToolbox] = useState(false)

  const switching = switchSeconds > 0 && Boolean(links.code && links.systemDesign)
  function switchView(next: WorkspaceMode): void {
    if (switching) return
    if (next === viewMode) {
      // Pin an automatically selected fallback without reloading it.
      if (!selection) setSelection({ mode: next })
      return
    }
    setSelection({ mode: next, parked: links[next] ? undefined : editorMode })
    startSwitchCountdown(links[next] ? switchCooldownSeconds : 0)
  }

  const countdown = switching ? <span className="switch-countdown">{switchSeconds}s</span> : null

  useEffect(() => {
    if (!isElectron) return
    const saved = localStorage.getItem('window-opacity')
    if (saved && Number.isFinite(Number(saved))) void window.api.setOpacity(Number(saved))
    const listener = (_event: unknown, open: boolean): void => setShowToolbox(open)
    return window.electron.ipcRenderer.on('toolbox:changed', listener)
  }, [])

  // Keep the native view across mode changes, but release it when leaving the room.
  const hasEditor = Boolean(editorUrl)
  useEffect(() => {
    if (!isElectron || !hasEditor) return
    return () => {
      window.electron.ipcRenderer.invoke('external-editor:clear').catch(() => {})
    }
  }, [hasEditor])

  const roomCode = currentRoom?.roomCode
  const openCurrentLink = (): void => {
    if (!externalViewUrl || !currentRoom || (!designView && !validCode(currentRoom))) return
    window.open(externalViewUrl, '_blank', 'noopener,noreferrer')
  }
  const nativeToolbox = isElectron && hasEditor
  const toolboxButton = (
    <Button
      type="text"
      icon={<ToolOutlined />}
      aria-label={t('toolbox.title')}
      title={t('toolbox.title')}
      aria-expanded={showToolbox}
      onClick={
        nativeToolbox ? () => void window.electron.ipcRenderer.invoke('toolbox:toggle') : undefined
      }
    />
  )
  const openLabel = t('room.enterWebVersion')
  return (
    <main className={isElectron ? 'workspace desktop' : 'workspace web'}>
      <header ref={externalToolbarRef} className="external-toolbar">
        {!isElectron && <strong className="web-brand">{t('header.title')}</strong>}
        {isElectron && (
          <div className="toolbar-primary">
            {currentRoom && (
              <nav className="view-switch" aria-label={t('room.switchWorkspace')}>
                <Button
                  type="text"
                  data-request-action
                  icon={designView && countdown ? countdown : <CodeOutlined />}
                  aria-pressed={!designView}
                  disabled={designView && switching}
                  onClick={() => switchView('code')}
                >
                  {t('room.code')}
                </Button>
                <Button
                  type="text"
                  data-request-action
                  icon={!designView && countdown ? countdown : <FileTextOutlined />}
                  aria-pressed={designView}
                  disabled={!designView && switching}
                  onClick={() => switchView('systemDesign')}
                >
                  {t('room.systemDesign')}
                </Button>
              </nav>
            )}

            <Button
              key={externalViewUrl}
              className="open-link"
              type="primary"
              icon={<ExportOutlined />}
              disabled={!externalViewUrl}
              aria-label={openLabel}
              title={openLabel}
              onClick={openCurrentLink}
            >
              {openLabel}
            </Button>
          </div>
        )}
        <div className="toolbar-actions">
          {children}
          {roomCode && <RoomCopyButton key={roomCode} roomCode={roomCode} />}
          {isElectron && onEdit && (
            <Button
              type="text"
              className="edit-room"
              icon={<EditOutlined />}
              aria-label={t('room.editTitle')}
              title={t('room.editTitle')}
              onClick={onEdit}
            >
              {t('common.edit')}
            </Button>
          )}
          {nativeToolbox ? (
            toolboxButton
          ) : (
            <Popover
              trigger="click"
              placement="bottomRight"
              content={
                <div className="workspace-settings">
                  <AppearanceSettings />
                </div>
              }
              open={showToolbox}
              onOpenChange={setShowToolbox}
            >
              {toolboxButton}
            </Popover>
          )}
          <Button
            type="text"
            className="sign-out"
            icon={<LogoutOutlined />}
            aria-label={t('auth.logout')}
            title={t('auth.logout')}
            onClick={logout}
          >
            {t('auth.logout')}
          </Button>
        </div>
      </header>
      {!currentRoom ? (
        <section className="status-screen" role="status">
          <Spin />
          {t(
            loading
              ? 'common.loading'
              : failed
                ? 'room.retrying'
                : isElectron
                  ? 'room.waitingForLink'
                  : 'room.waitingForRoom'
          )}
        </section>
      ) : !isElectron ? (
        <WebRoomConfiguration room={currentRoom} onEdit={onEdit} />
      ) : !externalViewUrl ? (
        <section className="status-screen link-notice" role="status">
          {expired ? <ClockCircleOutlined /> : <LinkOutlined />}
          <strong>{t(`room.${viewMode}`)}</strong>
          {t(expired ? 'room.linkExpired' : 'room.linkMissing')}
        </section>
      ) : null}
      {isElectron && editorMode && editorUrl && (
        <EmbeddedEditor
          key={`${editorMode}:${editorUrl}`}
          url={editorUrl}
          viewMode={editorMode}
          parked={!externalViewUrl}
          toolbarRef={externalToolbarRef}
          editing={Boolean(editing)}
          switchSeconds={switchSeconds}
        />
      )}
      {editing && (
        <Suspense fallback={<Spin fullscreen tip={t('common.loading')} />}>
          <RoomEditor room={editing} onClose={onClose} onSaved={onSaved} />
        </Suspense>
      )}
    </main>
  )
}

interface EmbeddedEditorProps {
  url: string
  viewMode: WorkspaceMode
  parked: boolean
  toolbarRef: RefObject<HTMLDivElement | null>
  editing: boolean
  switchSeconds: number
}

function EmbeddedEditor({
  url,
  viewMode,
  parked,
  toolbarRef,
  editing,
  switchSeconds
}: EmbeddedEditorProps): React.JSX.Element {
  const { t } = useTranslation()
  const scrollBarRef = useRef<HTMLDivElement>(null)
  // A mode switch already has a timer. Only start the entry countdown on mount.
  const [entrySeconds] = useCountdown(switchSeconds ? 0 : entryCountdownSeconds)
  const seconds = Math.max(switchSeconds, entrySeconds)
  const visible = !parked && seconds === 0

  useEffect(() => {
    const ipc = window.electron.ipcRenderer
    const toolbar = toolbarRef.current
    const scrollBar = scrollBarRef.current
    if (!toolbar || !scrollBar) return

    let top = Math.ceil(toolbar.getBoundingClientRect().bottom)
    let bottom = Math.ceil(scrollBar.getBoundingClientRect().height)
    ipc.invoke('external-editor:set', { url, viewMode, top, bottom }).catch(() => {})
    const observer = new ResizeObserver(() => {
      const height = Math.ceil(toolbar.getBoundingClientRect().bottom)
      const footerHeight = Math.ceil(scrollBar.getBoundingClientRect().height)
      if (height === top && footerHeight === bottom) return
      bottom = footerHeight
      top = height
      ipc.invoke('external-editor:toolbar-height', { url, top, bottom }).catch(() => {})
    })
    observer.observe(toolbar)
    observer.observe(scrollBar)
    return () => observer.disconnect()
  }, [url, viewMode, toolbarRef])

  useEffect(() => {
    void window.electron.ipcRenderer.invoke('external-editor:visibility', {
      url,
      visible,
      editing
    })
  }, [url, visible, editing])

  return (
    <>
      <div className="editor-stage" hidden={parked}>
        {!parked && !visible && (
          <section className="editor-loading" role="status">
            <Spin />
            <span>
              {t('common.loading')}
              <strong>{seconds}s</strong>
            </span>
          </section>
        )}
      </div>
      <footer ref={scrollBarRef} className="room-scroll-bar" hidden={parked}>
        {!parked && <HoverScrollControls />}
      </footer>
    </>
  )
}
