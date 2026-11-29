import { useEffect, useRef, useState } from 'react';
import { Button, Card, Layout, message, Modal, Space } from 'antd';
import { ArrowLeftOutlined, CodeOutlined, FileTextOutlined, GlobalOutlined, ToolOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { roomsAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { RoomCopyButton } from './RoomCopyButton';

interface RoomData {
  id: string;
  coderpadUrl?: string;
  coderpadExpiresAt?: string;
  systemDesignUrl?: string;
  roomCode?: string;
  members?: Array<{ role: string; user: { id: string } }>;
}

export default function RoomWorkspace() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const isElectron = Boolean(window.electron?.ipcRenderer);
  const [room, setRoom] = useState<RoomData | null>(null);
  const [preferredView, setPreferredView] = useState<'code' | 'systemDesign'>('code');
  const externalToolbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!roomId) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    let loaded = false;
    async function loadRoom(id: string) {
      try {
        const { data } = await roomsAPI.getRoom(id, true);
        if (!active) return;
        loaded = true;
        setRoom(data);
      } catch (error) {
        if (!active) return;
        const status = (error as { response?: { status?: number } }).response?.status;
        if (!loaded || status === 404) {
          message.error(t(status === 404 ? 'room.roomDeleted' : 'editor.loadRoomFailed'));
          navigate('/dashboard', { replace: true });
          return;
        }
      }
      if (active) timeout = setTimeout(() => loadRoom(id), 3000);
    }
    void loadRoom(roomId);
    return () => { active = false; clearTimeout(timeout); };
  }, [roomId, navigate, t]);

  const currentRoom = room?.id === roomId ? room : null;
  const designView = Boolean(currentRoom?.systemDesignUrl && (preferredView === 'systemDesign' || !currentRoom.coderpadUrl));
  const viewMode = designView ? 'systemDesign' : 'code';
  const expired = Boolean(!designView && currentRoom?.coderpadUrl && currentRoom.coderpadExpiresAt &&
    Date.parse(currentRoom.coderpadExpiresAt) <= Date.now());
  const externalViewUrl = expired ? undefined : designView ? currentRoom?.systemDesignUrl : currentRoom?.coderpadUrl;
  const [showToolbox, setShowToolbox] = useState(false);
  useEffect(() => {
    if (!isElectron) return;
    const saved = localStorage.getItem('window-opacity');
    if (saved && Number.isFinite(Number(saved))) void window.api.setOpacity(Number(saved));
    const listener = (_event: unknown, open: boolean) => setShowToolbox(open);
    return window.electron.ipcRenderer.on('toolbox:changed', listener);
  }, [isElectron]);

  // 🌐 Web 环境：进入“外部链接房间/系统设计视图”时提示用户打开外部链接（仅提示一次）
  useEffect(() => {
    if (isElectron) return;
    if (!roomId) return;
    if (!externalViewUrl) return;

    try {
      const key = `external-link-prompted:${roomId}:${viewMode}`;
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');

      Modal.confirm({
        title: t('room.openExternalLinkTitle') || '打开外部链接？',
        content:
          t('room.openExternalLinkContent') ||
          '该房间使用外部链接作为主要界面。是否现在在新标签页中打开？',
        okText: t('room.openLink') || t('room.enterWebVersion') || '打开链接',
        cancelText: t('common.cancel') || '取消',
        onOk: () => {
          try {
            window.open(externalViewUrl, '_blank', 'noopener,noreferrer');
          } catch (e) {
            console.error('Failed to open external link:', e);
          }
        },
      });
    } catch (e) {
      // sessionStorage 在部分环境可能不可用（例如禁用/隐私模式），此时降级为不提示
      console.warn('External link prompt skipped:', e);
    }
  }, [isElectron, roomId, viewMode, externalViewUrl, t]);

  // Keep the native view below the actual toolbar, including wrapped rows.
  useEffect(() => {
    if (!isElectron || !window.electron?.ipcRenderer) return;
    const ipc = window.electron.ipcRenderer;
    const toolbar = externalToolbarRef.current;
    if (!externalViewUrl || !toolbar) {
      ipc.invoke('external-editor:clear').catch(() => {});
      return;
    }

    let top = Math.ceil(toolbar.getBoundingClientRect().bottom);
    ipc.invoke('external-editor:set', { url: externalViewUrl, viewMode, top }).catch(() => {});
    const observer = new ResizeObserver(() => {
      const height = Math.ceil(toolbar.getBoundingClientRect().bottom);
      if (height === top) return;
      top = height;
      ipc.invoke('external-editor:toolbar-height', { url: externalViewUrl, top }).catch(() => {});
    });
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [isElectron, externalViewUrl, viewMode]);

  // 组件卸载时清理 BrowserView
  useEffect(() => {
    if (!isElectron || !window.electron?.ipcRenderer) return;
    return () => {
      window.electron.ipcRenderer.invoke('external-editor:clear').catch(() => {});
    };
  }, [isElectron]);

  if (!currentRoom) return <div>{t('common.loading')}</div>;
  const leave = <Button danger size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate('/dashboard')}>{t('room.leaveRoom')}</Button>;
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

  if (!externalViewUrl || !isElectron) {
    const canEdit = user?.role === 'admin' || currentRoom.members?.some(m => m.user.id === user?.id && m.role === 'admin');
    const title = expired ? 'room.codeLinkExpired' : !externalViewUrl ? 'room.noSharedLink' :
      designView ? 'room.externalSystemDesignLinkTitle' : 'room.externalCodeLinkTitle';
    const hint = expired ? (canEdit ? 'room.codeLinkExpiredAdminHint' : 'room.codeLinkExpiredUserHint') :
      !externalViewUrl ? 'room.noSharedLinkHint' : designView ? 'room.systemDesignWebVersionHint' : 'room.enterWebVersionHint';
    return (
      <Layout style={{ minHeight: '100%', padding: 24 }}>
        <Card title={t(title)} style={{ width: '100%', maxWidth: 560, margin: '0 auto auto' }}>
          {roomCode}
          <p>{t(hint)}</p>
          <Space wrap>{openLink}{switchView}{leave}</Space>
        </Card>
      </Layout>
    );
  }

  return (
    <Layout style={{ height: '100%' }}>
      <div ref={externalToolbarRef} className="external-toolbar">
        <div className="toolbar-actions">{leave}{switchView}{roomCode}{openLink}</div>
        <Button size="small" icon={<ToolOutlined />} aria-label={t('toolbox.title')}
          aria-expanded={showToolbox} onClick={() => void window.electron.ipcRenderer.invoke('toolbox:toggle')} />
      </div>
    </Layout>
  );
}
