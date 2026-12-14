import { useContext, useEffect, useRef, useState } from 'react';
import { Button, Card, Layout, Space } from 'antd';
import { LogoutOutlined, CodeOutlined, FileTextOutlined, GlobalOutlined, ToolOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { roomsAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { MouseThroughContext } from './AppTooltip';
import { RoomCopyButton } from './RoomCopyButton';

interface RoomData {
  id: string;
  coderpadUrl?: string;
  coderpadExpiresAt?: string;
  systemDesignUrl?: string;
  roomCode?: string;
  name?: string;
  status?: string;
  updatedAt?: string;
  createdAt?: string;
}

const scrollActions = ['top', 'up', 'down'] as const;
type ScrollAction = (typeof scrollActions)[number];
const scrollHoverMs = 1000;

function HoverScrollControls() {
  const { t } = useTranslation();
  const mouseThrough = useContext(MouseThroughContext);
  const [pending, setPending] = useState<ScrollAction | null>(null);
  const inFlight = useRef(false);

  function cancel() {
    setPending(null);
  }

  // Both pointer events and click-through polling feed the same hover timer.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (inFlight.current) return;
      inFlight.current = true;
      void window.electron.ipcRenderer.invoke('external-editor:scroll', pending)
        .catch(() => {})
        .finally(() => { inFlight.current = false; });
      if (pending === 'top') cancel();
    }, scrollHoverMs);
    return () => clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    cancel();
    if (!mouseThrough) {
      window.addEventListener('blur', cancel);
      return () => window.removeEventListener('blur', cancel);
    }

    // A click-through window receives no DOM pointer events, including leave.
    let disposed = false;
    let pollTimer: ReturnType<typeof setTimeout>;
    let hovered: ScrollAction | undefined;
    async function poll() {
      const ipc = window.electron.ipcRenderer;
      const point = await ipc.invoke('external-editor:hover-point').catch(() => null);
      if (disposed) return;
      const button = point && document.elementFromPoint(point.x, point.y)?.closest('[data-scroll-action]');
      const action = scrollActions.find(item => item === button?.getAttribute('data-scroll-action'));
      if (action !== hovered) {
        hovered = action;
        setPending(action ?? null);
      }
      pollTimer = setTimeout(poll, 50);
    }
    void poll();
    return () => {
      disposed = true;
      clearTimeout(pollTimer);
    };
  }, [mouseThrough]);

  return scrollActions.map(action => (
    <Button key={action} className="hover-scroll-button" data-scroll-action={action} aria-description={t(action === 'top' ? 'room.scroll.hover' : 'room.scroll.repeat')}
      onPointerEnter={event => {
        if (event.pointerType !== 'mouse' || mouseThrough) return;
        setPending(action);
      }}
      onPointerLeave={mouseThrough ? undefined : cancel}
      onPointerCancel={mouseThrough ? undefined : cancel}>
      <span>{t(`room.scroll.${action}`)}</span>
      {pending === action && (
        <span className="hover-scroll-progress" aria-hidden="true"
          style={{ animationDuration: `${scrollHoverMs}ms`, animationIterationCount: action === 'top' ? 1 : 'infinite' }} />
      )}
    </Button>
  ));
}

function usableLink(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function lastUpdated(room: RoomData) {
  return Date.parse(room.updatedAt || room.createdAt || '') || 0;
}

export default function RoomWorkspace() {
  const { roomId } = useParams<{ roomId: string }>();
  const { t } = useTranslation();
  const { logout } = useAuth();
  const [rooms, setRooms] = useState<RoomData[] | null>(null);
  const [selectedId, setSelectedId] = useState(roomId);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { data } = await roomsAPI.getMyRooms(undefined, controller.signal);
        if (controller.signal.aborted) return;
        const now = Date.now();
        const available = (data as RoomData[])
          .filter(room => room.id && (!room.status || room.status === 'normal'))
          .map(room => ({
            ...room,
            coderpadUrl: room.coderpadExpiresAt && Date.parse(room.coderpadExpiresAt) <= now
              ? undefined : usableLink(room.coderpadUrl),
            systemDesignUrl: usableLink(room.systemDesignUrl),
          }))
          .filter(room => room.coderpadUrl || room.systemDesignUrl)
          .sort((a, b) => lastUpdated(b) - lastUpdated(a));
        setRooms(available);
        // Keep an open editor stable when another assignment is updated.
        setSelectedId(id => available.some(room => room.id === id) ? id : available[0]?.id);
        setFailed(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        const status = (error as { response?: { status?: number } }).response?.status;
        if (status === 403) setRooms([]);
        setFailed(true);
      }
      if (!controller.signal.aborted) timeout = setTimeout(refresh, 3000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, []);

  const currentRoom = rooms?.find(room => room.id === selectedId);
  if (!rooms && !failed) return <div>{t('common.loading')}</div>;
  if (!currentRoom) {
    return (
      <Layout style={{ minHeight: '100%', padding: 24 }}>
        <Card style={{ margin: 'auto', textAlign: 'center' }}>
          <p role="status">{t(failed ? 'room.retrying' : 'room.waitingForLink')}</p>
          <Button icon={<LogoutOutlined />} onClick={logout}>{t('auth.logout')}</Button>
        </Card>
      </Layout>
    );
  }

  return (
    <WorkspaceView key={currentRoom.id} currentRoom={currentRoom}>
      {rooms && rooms.length > 1 && (
        <select className="workspace-selector" aria-label={t('room.switchWorkspace')}
          value={currentRoom.id} onChange={event => setSelectedId(event.target.value)}>
          {rooms.map(room => (
            <option key={room.id} value={room.id}>{room.name || room.roomCode || room.id}</option>
          ))}
        </select>
      )}
    </WorkspaceView>
  );
}

function WorkspaceView({ currentRoom, children }: React.PropsWithChildren<{ currentRoom: RoomData }>) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const isElectron = Boolean(window.electron?.ipcRenderer);
  const [preferredView, setPreferredView] = useState<'code' | 'systemDesign'>('code');
  const scrollBarRef = useRef<HTMLDivElement>(null);
  const externalToolbarRef = useRef<HTMLDivElement>(null);
  const designView = Boolean(currentRoom.systemDesignUrl && (preferredView === 'systemDesign' || !currentRoom.coderpadUrl));
  const viewMode = designView ? 'systemDesign' : 'code';
  const externalViewUrl = designView ? currentRoom.systemDesignUrl : currentRoom.coderpadUrl;
  const [showToolbox, setShowToolbox] = useState(false);
  useEffect(() => {
    if (!isElectron) return;
    const saved = localStorage.getItem('window-opacity');
    if (saved && Number.isFinite(Number(saved))) void window.api.setOpacity(Number(saved));
    const listener = (_event: unknown, open: boolean) => setShowToolbox(open);
    return window.electron.ipcRenderer.on('toolbox:changed', listener);
  }, [isElectron]);

  useEffect(() => {
    if (!isElectron && externalViewUrl) window.location.replace(externalViewUrl);
  }, [isElectron, externalViewUrl]);

  // Reserve space for both toolbars around the embedded native view.
  useEffect(() => {
    if (!isElectron || !window.electron?.ipcRenderer) return;
    const ipc = window.electron.ipcRenderer;
    const toolbar = externalToolbarRef.current;
    const scrollBar = scrollBarRef.current;
    if (!externalViewUrl || !toolbar || !scrollBar) {
      ipc.invoke('external-editor:clear').catch(() => {});
      return;
    }

    let top = Math.ceil(toolbar.getBoundingClientRect().bottom);
    let bottom = Math.ceil(scrollBar.getBoundingClientRect().height);
    ipc.invoke('external-editor:set', { url: externalViewUrl, viewMode, top, bottom }).catch(() => {});
    const observer = new ResizeObserver(() => {
      const height = Math.ceil(toolbar.getBoundingClientRect().bottom);
      const footerHeight = Math.ceil(scrollBar.getBoundingClientRect().height);
      if (height === top && footerHeight === bottom) return;
      bottom = footerHeight;
      top = height;
      ipc.invoke('external-editor:toolbar-height', { url: externalViewUrl, top, bottom }).catch(() => {});
    });
    observer.observe(toolbar);
    observer.observe(scrollBar);
    return () => observer.disconnect();
  }, [isElectron, externalViewUrl, viewMode]);

  // 组件卸载时清理 BrowserView
  useEffect(() => {
    if (!isElectron || !window.electron?.ipcRenderer) return;
    return () => {
      window.electron.ipcRenderer.invoke('external-editor:clear').catch(() => {});
    };
  }, [isElectron]);

  const signOut = (
    <Button size="small" icon={<LogoutOutlined />} onClick={logout}>{t('auth.logout')}</Button>
  );
  const switchView = currentRoom.coderpadUrl && currentRoom.systemDesignUrl && (
    <Button size="small" className="view-switch" icon={designView ? <CodeOutlined /> : <FileTextOutlined />}
      onClick={() => setPreferredView(designView ? 'code' : 'systemDesign')}>
      {t(designView ? 'room.switchToCode' : 'room.switchToSystemDesign')}
    </Button>
  );
  const roomCode = currentRoom.roomCode && (
    <Space size={4}>
      <span>{t('room.roomCode')}</span>
      <RoomCopyButton key={currentRoom.roomCode} roomCode={currentRoom.roomCode} text={currentRoom.roomCode}
        label={t('room.copyRoomCode', { code: currentRoom.roomCode })}
        success={t('room.roomCodeCopied')} failure={t('editor.copyFailed', { roomCode: currentRoom.roomCode })} />
    </Space>
  );
  const openLink = externalViewUrl && (
    <Button size="small" type="primary" icon={<GlobalOutlined />}
      onClick={() => window.open(externalViewUrl, '_blank', 'noopener,noreferrer')}>{t('room.enterWebVersion')}</Button>
  );

  if (!isElectron) return <div>{t('common.loading')}</div>;

  return (
    <Layout style={{ height: '100%' }}>
      <div ref={externalToolbarRef} className="external-toolbar">
        <div className="toolbar-actions">{children}{switchView}{roomCode}{openLink}{signOut}</div>
        <Button size="small" icon={<ToolOutlined />} aria-label={t('toolbox.title')}
          aria-expanded={showToolbox} onClick={() => void window.electron.ipcRenderer.invoke('toolbox:toggle')} />
      </div>
      <div ref={scrollBarRef} className="room-scroll-bar">
        <HoverScrollControls key={externalViewUrl} />
      </div>
    </Layout>
  );
}
