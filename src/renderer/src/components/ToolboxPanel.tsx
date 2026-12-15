import { useEffect, useState } from 'react'
import { Button, Slider, Switch } from 'antd'
import { AppearanceSettings } from '../contexts/Appearance'
import { CloseOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useButtonCooldown, useRequestGuard } from '../hooks/useActionGuard'

export default function ToolboxPanel(): React.JSX.Element {
  const { t } = useTranslation()
  const [opacity, setOpacity] = useState<number | null>(null)
  const [visible, setVisible] = useState<boolean | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState(false)
  const { run, pending } = useRequestGuard()
  useButtonCooldown()
  useEffect(() => {
    void window.api.getOpacity().then((value) => setOpacity(Math.round(value * 100)))
    void window.api
      .getScreenShareVisible()
      .then(setVisible)
      .catch(() => setError(true))
    void window.api.getScrollStatus().then(setStatus)
    return window.api.onScrollStatusChanged(setStatus)
  }, [])
  return (
    <section className="toolbox-panel" aria-label={t('toolbox.title')}>
      <header>
        <strong>{t('toolbox.title')}</strong>
        <Button
          type="text"
          size="small"
          aria-label={t('toolbox.close')}
          icon={<CloseOutlined />}
          onClick={() => void window.electron.ipcRenderer.invoke('toolbox:close')}
        />
      </header>
      <label className="setting-label">
        {t('toolbox.opacity')} <output>{opacity === null ? '—' : opacity + '%'}</output>
      </label>
      <Slider
        ariaLabelForHandle={t('toolbox.opacity')}
        min={10}
        max={100}
        value={opacity ?? 100}
        disabled={opacity === null}
        tooltip={{ open: false }}
        onChange={(value) => {
          setOpacity(value)
          localStorage.setItem('window-opacity', String(value / 100))
          void window.api.setOpacity(value / 100)
        }}
      />
      <AppearanceSettings />
      <label className="toolbox-row">
        {t('toolbox.stealthMode')}
        <Switch
          aria-label={t('toolbox.stealthMode')}
          checked={visible === false}
          disabled={visible === null}
          loading={pending.has('share')}
          onChange={(enabled) =>
            void run('share', async () => {
              try {
                setVisible(await window.api.setScreenShareVisible(!enabled))
                setError(false)
              } catch {
                setError(true)
                return false
              }
              return true
            })
          }
        />
      </label>
      {error && <small role="alert">{t('toolbox.screenShareError')}</small>}
      {window.api.getPlatform() === 'darwin' && (
        <Button
          className="scroll-settings"
          block
          danger={status === 'permission' || status === 'unavailable'}
          onClick={() => void window.api.openScrollSettings()}
        >
          {t('mouseThrough.scrollSettings')}
        </Button>
      )}
    </section>
  )
}
