import React, { useEffect } from 'react'
import { Form, Input, Button, Dropdown, Checkbox } from 'antd'
import { UserOutlined, LockOutlined, GlobalOutlined } from '@ant-design/icons'
import { useAuth } from '../contexts/useAuth'
import { useTranslation } from 'react-i18next'
import { languageOptions } from '../i18n'
import { useRequestGuard } from '../hooks/useActionGuard'

const Login: React.FC = () => {
  const { login, loginLoading } = useAuth()
  const { run } = useRequestGuard()
  const { t, i18n } = useTranslation()
  const [form] = Form.useForm()

  // 组件加载时从localStorage读取保存的账号密码
  useEffect(() => {
    const savedCredentials = localStorage.getItem('electron_saved_credentials')
    if (savedCredentials) {
      try {
        const { username, password, remember } = JSON.parse(savedCredentials)
        if (remember) {
          form.setFieldsValue({
            username,
            password,
            remember: true
          })
        }
      } catch (error) {
        console.error('Failed to parse saved credentials:', error)
      }
    }
  }, [form])

  const onLogin = async (values: {
    username: string
    password: string
    remember?: boolean
  }): Promise<boolean> => {
    const { username, password, remember } = values

    // 处理记住密码
    if (remember) {
      localStorage.setItem(
        'electron_saved_credentials',
        JSON.stringify({
          username,
          password,
          remember: true
        })
      )
    } else {
      localStorage.removeItem('electron_saved_credentials')
    }

    return login({ username, password })
  }

  return (
    <main className="login-screen">
      <section className="login-card">
        <header className="login-controls">
          <h1>
            <svg className="login-mark" viewBox="0 0 32 32" aria-hidden="true">
              <path
                d="m8 10 6 6-6 6m9 0h7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {t('header.title')}
          </h1>
          <Dropdown
            trigger={['click']}
            menu={{
              selectedKeys: [i18n.resolvedLanguage ?? 'en-US'],
              items: languageOptions.map(({ value, label }) => ({ key: value, label })),
              onClick: ({ key }) => void i18n.changeLanguage(key)
            }}
          >
            <Button type="text" icon={<GlobalOutlined />} aria-label={t('settings.language')}>
              {languageOptions.find(({ value }) => value === i18n.resolvedLanguage)?.label ??
                'English'}
            </Button>
          </Dropdown>
        </header>
        <p>{t('auth.subtitle')}</p>
        <Form
          name="login"
          form={form}
          onFinish={(values) => run('login', () => onLogin(values))}
          autoComplete="off"
          layout="vertical"
        >
          <Form.Item
            name="username"
            rules={[{ required: true, message: t('auth.pleaseEnterUsername') }]}
          >
            <Input
              prefix={<UserOutlined />}
              aria-label={t('auth.username')}
              placeholder={t('auth.username')}
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="password"
            rules={[{ required: true, message: t('auth.pleaseEnterPassword') }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              aria-label={t('auth.password')}
              placeholder={t('auth.password')}
              size="large"
            />
          </Form.Item>

          <Form.Item name="remember" valuePropName="checked">
            <Checkbox>{t('auth.rememberPassword')}</Checkbox>
          </Form.Item>

          <Form.Item>
            <Button type="primary" htmlType="submit" loading={loginLoading} size="large" block>
              {t('auth.login')}
            </Button>
          </Form.Item>
        </Form>
      </section>
    </main>
  )
}

export default Login
