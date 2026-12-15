import { App, Button, DatePicker, Form, Input, Modal, Popconfirm } from 'antd'
import { useState } from 'react'
import { StopOutlined } from '@ant-design/icons'
import { isAxiosError } from 'axios'
import dayjs, { type Dayjs } from 'dayjs'
import 'dayjs/locale/zh-cn'
import { useTranslation } from 'react-i18next'
import { useRequestGuard } from '../hooks/useActionGuard'
import { roomsAPI, type RoomData, type RoomSettings } from '../services/api'

interface EditorProps {
  room: RoomData
  onClose: () => void
  onSaved: (room: RoomData) => void
}

interface FormValues {
  name: string
  description: string
  coderpadUrl: string
  coderpadExpiresAt?: Dayjs | null
  systemDesignUrl: string
}

function validUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export default function RoomEditor({ room, onClose, onSaved }: EditorProps): React.JSX.Element {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const { run, pending } = useRequestGuard()
  const [form] = Form.useForm<FormValues>()
  const [confirmClose, setConfirmClose] = useState(false)
  // Keep the original calendar date stable, even across midnight or a room refresh.
  const [initial] = useState<FormValues>(() => ({
    name: room.name ?? '',
    description: room.description ?? '',
    coderpadUrl: room.coderpadUrl ?? '',
    coderpadExpiresAt: room.coderpadExpiresAt
      ? dayjs(room.coderpadExpiresAt)
      : dayjs().add(2, 'day'),
    systemDesignUrl: room.systemDesignUrl ?? ''
  }))
  const codeUrl = Form.useWatch('coderpadUrl', form) ?? room.coderpadUrl ?? ''
  const busy = pending.has('edit')
  const urlRule = {
    validator: (_: unknown, value?: string): Promise<void> =>
      !value?.trim() || validUrl(value)
        ? Promise.resolve()
        : Promise.reject(new Error(t('room.coderpadUrlInvalid')))
  }

  function save(changes: Partial<RoomSettings>): void {
    void run('edit', async () => {
      try {
        const { data } = await roomsAPI.updateRoom(room.id, changes)
        onSaved(data)
        message.success(t('common.success'))
        return true
      } catch (error) {
        const detail = isAxiosError(error) && error.response?.data?.message
        message.error(Array.isArray(detail) ? detail.join(' · ') : detail || t('common.error'))
        return false
      }
    })
  }

  function changesFrom(values: FormValues): Partial<RoomSettings> {
    const changes: Partial<RoomSettings> = {}
    const code = values.coderpadUrl.trim()
    const design = values.systemDesignUrl.trim()
    if (values.name.trim() !== initial.name.trim()) changes.name = values.name.trim()
    if (values.description !== initial.description) changes.description = values.description
    if (design !== initial.systemDesignUrl.trim()) changes.systemDesignUrl = design || null
    const dateChanged =
      code &&
      values.coderpadExpiresAt?.format('YYYY-MM-DD') !==
        initial.coderpadExpiresAt?.format('YYYY-MM-DD')
    if (code !== initial.coderpadUrl.trim() || dateChanged) {
      changes.coderpadUrl = code || null
      changes.coderpadExpiresAt = code
        ? (values.coderpadExpiresAt ?? dayjs().add(2, 'day')).endOf('day').toISOString()
        : null
    }
    return changes
  }

  function requestClose(): void {
    if (busy || confirmClose) return
    if (Object.keys(changesFrom(form.getFieldsValue(true))).length) setConfirmClose(true)
    else onClose()
  }

  function submit(values: FormValues): void {
    const changes = changesFrom(values)
    if (Object.keys(changes).length) save(changes)
    else onClose()
  }

  return (
    <Modal
      className="room-editor"
      title={t('room.editTitle')}
      open
      footer={null}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy && !confirmClose}
      onCancel={requestClose}
    >
      <Form<FormValues>
        form={form}
        name="edit-room"
        layout="vertical"
        disabled={busy}
        initialValues={initial}
        onFinish={submit}
      >
        <div className="room-fields">
          <Form.Item
            name="name"
            label={t('room.roomName')}
            rules={[{ required: true, whitespace: true, message: t('room.nameRequired') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="description" label={t('room.roomDescription')}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="coderpadUrl" label={t('room.coderpadUrl')} rules={[urlRule]}>
            <Input placeholder={t('room.coderpadUrlPlaceholder')} maxLength={2048} allowClear />
          </Form.Item>
          {validUrl(codeUrl) && (
            <div className="room-expiry">
              <Form.Item name="coderpadExpiresAt" label={t('room.coderpadExpiresAt')}>
                <DatePicker />
              </Form.Item>
              {room.coderpadUrl && codeUrl.trim() === room.coderpadUrl && (
                <Popconfirm
                  title={t('room.markLinkExpiredConfirmTitle')}
                  description={t('room.markLinkExpiredConfirmContent')}
                  okText={t('common.confirm')}
                  cancelText={t('common.cancel')}
                  okButtonProps={{ danger: true }}
                  onConfirm={() =>
                    save({ coderpadExpiresAt: new Date(Date.now() - 1000).toISOString() })
                  }
                >
                  <Button danger icon={<StopOutlined />}>
                    {t('room.markLinkExpired')}
                  </Button>
                </Popconfirm>
              )}
            </div>
          )}
          <Form.Item name="systemDesignUrl" label={t('room.systemDesignUrl')} rules={[urlRule]}>
            <Input placeholder={t('room.systemDesignUrlPlaceholder')} maxLength={2048} allowClear />
          </Form.Item>
        </div>
        <footer>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" htmlType="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </footer>
      </Form>
      <Modal
        className="discard-room-changes"
        transitionName=""
        title={t('room.unsavedTitle')}
        open={confirmClose}
        width={380}
        centered
        closable={false}
        onCancel={() => setConfirmClose(false)}
        onOk={onClose}
        okButtonProps={{ danger: true }}
        okText={t('room.discard')}
        cancelText={t('room.continueEditing')}
      >
        {t('room.unsavedHint')}
      </Modal>
    </Modal>
  )
}
