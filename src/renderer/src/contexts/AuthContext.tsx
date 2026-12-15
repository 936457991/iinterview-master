import { useEffect, useState, type PropsWithChildren } from 'react'
import { App } from 'antd'
import { isAxiosError } from 'axios'
import { useTranslation } from 'react-i18next'
import { authAPI, setSessionExpiredHandler } from '../services/api'

import { AuthContext, type User } from './useAuth'

function savedUser(): User | null {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null')
    if (localStorage.getItem('token') && user?.id != null && typeof user.username === 'string')
      return user
  } catch {
    // An invalid saved session should return to login.
  }
  return null
}

export function AuthProvider({ children }: PropsWithChildren): React.JSX.Element {
  const { message, modal } = App.useApp()
  const { t } = useTranslation()
  const [user, setUser] = useState(savedUser)
  const [loginLoading, setLoginLoading] = useState(false)

  function clearSession(): void {
    setUser(null)
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }

  useEffect(() => {
    setSessionExpiredHandler(() => {
      clearSession()
      modal.error({
        title: t('auth.authFailedTitle'),
        content: t('auth.authFailedMessage'),
        okText: t('auth.relogin')
      })
    })
    return () => setSessionExpiredHandler()
  }, [modal, t])

  async function login(credentials: { username: string; password: string }): Promise<boolean> {
    setLoginLoading(true)
    try {
      const { data } = await authAPI.login(credentials)
      if (!data.access_token || !data.user || data.success === false) {
        message.error(data.message || t('auth.loginFailed'))
        return false
      }
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('user', JSON.stringify(data.user))
      setUser(data.user)
      return true
    } catch (error) {
      message.error((isAxiosError(error) && error.response?.data?.message) || t('auth.loginFailed'))
      return false
    } finally {
      setLoginLoading(false)
    }
  }

  function logout(): void {
    clearSession()
    message.success(t('auth.logoutSuccess'))
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, loginLoading }}>
      {children}
    </AuthContext.Provider>
  )
}
