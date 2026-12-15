import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type PropsWithChildren
} from 'react'
import { App as AntApp, ConfigProvider, Segmented, Switch, theme, type ThemeConfig } from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import { useTranslation } from 'react-i18next'
import { languageOptions, languagePreference } from '../i18n'

const preference = 'interviewhelp-theme'
const Appearance = createContext({ dark: false, toggle: () => {} })

function savedDark(): boolean {
  return localStorage.getItem(preference) === 'dark'
}

function palette(dark: boolean): ThemeConfig {
  const accent = dark ? '#83dfc7' : '#245fd6'
  const track = dark ? '#268373' : accent
  return {
    algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: accent,
      colorPrimaryHover: dark ? '#a4eedc' : '#4177e3',
      colorPrimaryActive: dark ? '#61c7ac' : '#194bbe',
      colorBgContainer: dark ? '#1b212b' : '#ffffff',
      colorBgElevated: dark ? '#222b38' : '#ffffff',
      colorText: dark ? '#ecf1f8' : '#172441',
      colorTextSecondary: dark ? '#abb8cb' : '#586982',
      colorTextPlaceholder: dark ? '#a0afc3' : '#64758d',
      colorBorder: dark ? '#39465a' : '#d7e0ec',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
      borderRadiusSM: 6,
      borderRadius: 8,
      borderRadiusLG: 12,
      boxShadow: 'var(--shadow)',
      boxShadowSecondary: 'var(--shadow)',
      boxShadowTertiary: 'var(--shadow-sm)',
      motionDurationFast: 'var(--motion-fast)',
      motionDurationMid: 'var(--motion-mid)',
      motionDurationSlow: 'var(--motion-slow)'
    },
    components: {
      Button: {
        primaryColor: dark ? '#102c27' : '#fff',
        primaryShadow: 'none',
        defaultShadow: 'none'
      },
      Input: { activeBorderColor: accent, hoverBorderColor: accent },
      Segmented: {
        trackBg: 'var(--subtle)',
        itemSelectedBg: 'var(--panel)',
        itemSelectedColor: accent,
        itemColor: 'var(--muted)',
        itemHoverColor: 'var(--ink)'
      },
      Slider: {
        railBg: 'var(--line)',
        trackBg: track,
        trackHoverBg: track,
        handleColor: track,
        handleActiveColor: track,
        handleSize: 12,
        handleSizeHover: 12
      },
      Switch: {
        colorPrimary: track,
        colorPrimaryHover: dark ? '#339582' : '#194bbe',
        trackHeight: 20,
        trackMinWidth: 36,
        handleSize: 16
      }
    }
  }
}
const palettes = { light: palette(false), dark: palette(true) }

export function AppearanceProvider({ children }: PropsWithChildren): React.JSX.Element {
  const { i18n } = useTranslation()
  const english = i18n.resolvedLanguage?.startsWith('en')
  const [dark, setDark] = useState(savedDark)
  const mode = dark ? 'dark' : 'light'
  const toggle = (): void => {
    localStorage.setItem(preference, dark ? 'light' : 'dark')
    setDark(!dark)
  }

  // The toolbox is a separate document on the same origin as the main view.
  useEffect(() => {
    const sync = (event: StorageEvent): void => {
      if (!event.key || event.key === preference) setDark(savedDark())
      if (event.key === languagePreference) {
        const language = localStorage.getItem(languagePreference)
        if (
          language &&
          language !== i18n.language &&
          languageOptions.some(({ value }) => value === language)
        ) {
          void i18n.changeLanguage(language)
        }
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [i18n])
  useLayoutEffect(() => {
    document.documentElement.lang = english ? 'en-US' : 'zh-CN'
  }, [english])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = mode
    if (window.api?.getPlatform() === 'win32' && location.hash !== '#toolbox') {
      void window.electron.ipcRenderer.invoke('titlebar:theme', mode)
    }
  }, [mode])

  return (
    <Appearance.Provider value={{ dark, toggle }}>
      <ConfigProvider locale={english ? enUS : zhCN} theme={palettes[mode]}>
        <AntApp component={false}>{children}</AntApp>
      </ConfigProvider>
    </Appearance.Provider>
  )
}

export function AppearanceSettings(): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const { dark, toggle } = useContext(Appearance)
  return (
    <>
      <div className="toolbox-row">
        {t('settings.language')}
        <Segmented
          aria-label={t('settings.language')}
          value={i18n.resolvedLanguage ?? 'en-US'}
          options={languageOptions}
          onChange={(language) => void i18n.changeLanguage(language)}
        />
      </div>
      <label className="toolbox-row">
        {t('settings.darkTheme')}
        <Switch
          className="theme-button"
          aria-label={t('settings.darkTheme')}
          checked={dark}
          onChange={toggle}
        />
      </label>
    </>
  )
}
