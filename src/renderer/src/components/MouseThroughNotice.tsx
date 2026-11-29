import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './MouseThroughNotice.css';
import { MouseThroughContext } from './AppTooltip';

export default function MouseThroughNotice({ children }: React.PropsWithChildren) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [baseTitle] = useState(() => document.title);

  const [registeredKey, setRegisteredKey] = useState<string | null | undefined>();
  useEffect(() => {
    if (window.api?.getPlatform() !== 'win32') return;
    let mounted = true;
    window.api.getMouseThroughShortcut().then(key => {
      if (mounted) setRegisteredKey(key);
    }).catch(error => console.warn('Could not read click-through shortcut', error));
    return () => { mounted = false; };
  }, []);

  const [scrollStatus, setScrollStatus] = useState('idle');
  useEffect(() => {
    const api = window.api;
    if (!api?.onScrollStatusChanged) return;
    let initial = true;
    const unsubscribe = api.onScrollStatusChanged(status => {
      initial = false;
      setScrollStatus(status);
    });
    api.getScrollStatus().then(status => {
      if (initial) setScrollStatus(status);
    }).catch(error => console.warn('Could not read wheel status', error));
    return () => { initial = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    const api = window.api;
    if (!api?.onMouseThroughModeChanged) return;

    let acceptInitialState = true;
    const unsubscribe = api.onMouseThroughModeChanged(enabled => {
      acceptInitialState = false;
      setEnabled(enabled);
    });
    api.getMouseThroughMode().then(enabled => {
      if (acceptInitialState) setEnabled(enabled);
    }).catch(error => console.warn('Could not read click-through state', error));

    return () => {
      acceptInitialState = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-mouse-through', enabled);
    return () => document.documentElement.removeAttribute('data-mouse-through');
  }, [enabled]);

  const usingAlternate = registeredKey === 'Control+Alt+Shift+X';
  const mac = window.api?.getPlatform() === 'darwin';
  const shortcut = mac ? '⌘⌥X'
    : usingAlternate ? 'Ctrl+Alt+Shift+X' : 'Ctrl+Alt+X';
  let status = '';
  if (enabled) {
    const key = scrollStatus === 'permission' ? 'scrollPermission'
      : scrollStatus === 'unavailable' ? 'scrollUnavailable' : 'hint';
    status = t(`mouseThrough.${key}`, { shortcut });
  } else if (registeredKey === null) {
    status = t('mouseThrough.shortcutBusy');
  } else if (usingAlternate) {
    status = t('mouseThrough.alternateShortcut', { shortcut });
  } else if (scrollStatus === 'permission') {
    status = t('mouseThrough.settingsHint');
  }

  const titleStatus = enabled ? t('mouseThrough.hint', { shortcut }) : mac ? '' : status;
  useEffect(() => {
    if (!window.api) return;
    document.title = titleStatus ? `${baseTitle} · ${titleStatus}` : baseTitle;
    return () => { document.title = baseTitle; };
  }, [baseTitle, titleStatus]);

  return (
    <MouseThroughContext.Provider value={enabled}>
      <span role="status" className="mouse-through-announcement">{status}</span>
      {(mac || window.api?.getPlatform() === 'win32') && (
        <header className="desktop-titlebar" data-platform={window.api.getPlatform()}>
          <span className="app-name">{baseTitle}</span>
          {enabled && <><strong className="through-badge">{t('mouseThrough.active')}</strong>
            <span>{t('mouseThrough.exit', { shortcut })}</span></>}
          {!enabled && titleStatus && <span className="shortcut-note">{titleStatus}</span>}
        </header>
      )}
        <div className="app-page">{children}</div>

    </MouseThroughContext.Provider>
  );
}
