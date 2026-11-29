import { useEffect, useState } from 'react';
import { Button, message } from 'antd';
import { CheckOutlined, CopyOutlined, LoadingOutlined } from '@ant-design/icons';
import { AppTooltip } from './AppTooltip';
import { useRequestGuard } from '../hooks/useActionGuard';

interface Props {
  text: string;
  label: string;
  success: string;
  failure: string;
  roomCode?: string;
  hint?: string;
}

export function RoomCopyButton({ text, label, success, failure, roomCode, hint }: Props) {
  const { run, pending } = useRequestGuard();
  const [copiedAt, setCopiedAt] = useState(0);
  const busy = pending.has('copy');
  useEffect(() => {
    if (!copiedAt) return;
    const timer = setTimeout(() => setCopiedAt(0), 1200);
    return () => clearTimeout(timer);
  }, [copiedAt]);

  const copy = () => run('copy', async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAt(Date.now());
      return true;
    } catch {
      setCopiedAt(0);
      message.error(failure);
      return false;
    }
  });

  const button = <Button size="small" className="room-copy" data-icon-only={!roomCode}
    data-request-action aria-label={label} aria-busy={busy} onClick={copy}>
    <span className="room-copy-label" style={{ visibility: busy || copiedAt ? 'hidden' : 'visible' }}>
      {roomCode ?? <CopyOutlined />}
    </span>
    {(busy || !!copiedAt) && <span className="room-copy-feedback" aria-hidden="true">
      {busy ? <LoadingOutlined /> : <CheckOutlined />}
    </span>}
  </Button>;
  return <>
    {hint ? <AppTooltip title={hint}>{button}</AppTooltip> : button}
    <span className="mouse-through-announcement" role="status">{copiedAt && !busy ? success : ''}</span>
  </>;
}
