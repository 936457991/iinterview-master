import { useEffect, useState } from 'react'
import { App, Button } from 'antd'
import { CheckOutlined, CopyOutlined, LoadingOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useRequestGuard } from '../hooks/useActionGuard'

export function RoomCopyButton({ roomCode }: { roomCode: string }): React.JSX.Element {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const { run, pending } = useRequestGuard()
  const [copiedAt, setCopiedAt] = useState(0)
  const busy = pending.has('copy')
  useEffect(() => {
    if (!copiedAt) return
    const timer = setTimeout(() => setCopiedAt(0), 1200)
    return () => clearTimeout(timer)
  }, [copiedAt])

  const copy = (): Promise<void> =>
    run('copy', async () => {
      try {
        await navigator.clipboard.writeText(roomCode)
        setCopiedAt(Date.now())
        return true
      } catch {
        setCopiedAt(0)
        message.error(t('editor.copyFailed', { roomCode }))
        return false
      }
    })

  return (
    <>
      <Button
        type="text"
        className="room-copy"
        data-request-action
        aria-label={t('room.copyRoomCode', { code: roomCode })}
        title={t('room.copyRoomCode', { code: roomCode })}
        aria-busy={busy}
        onClick={copy}
      >
        <span className="room-code-label">{t('room.roomCode')}</span>
        <span className="room-code-value">{roomCode}</span>
        {busy ? <LoadingOutlined /> : copiedAt ? <CheckOutlined /> : <CopyOutlined />}
      </Button>
      <span className="mouse-through-announcement" role="status">
        {copiedAt && !busy ? t('room.roomCodeCopied') : ''}
      </span>
    </>
  )
}
