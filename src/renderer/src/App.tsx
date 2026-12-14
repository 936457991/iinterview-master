import React from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider, type ThemeConfig } from 'antd';
import { useTranslation } from 'react-i18next';
import enUS from 'antd/locale/en_US';
import { useButtonCooldown } from './hooks/useActionGuard';
import zhCN from 'antd/locale/zh_CN';
import 'dayjs/locale/zh-cn';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Login from './components/Login';
import MouseThroughNotice from './components/MouseThroughNotice';
import RoomWorkspace from './components/RoomWorkspace';
import 'antd/dist/reset.css';

// Supplying a theme in both languages keeps Ant's provider tree mounted.
const defaultTheme: ThemeConfig = {};
const englishTheme: ThemeConfig = {
  token: {
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    colorTextHeading: '#192b42',
    borderRadius: 8,
  },
};

function WorkspaceRoutes() {
  const { user, loading } = useAuth();
  const { t } = useTranslation();
  if (loading) return <div>{t('common.loading')}</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/workspace" replace /> : <Login />} />
      <Route path="/workspace" element={user ? <RoomWorkspace /> : <Navigate to="/login" replace />} />
      <Route path="/room/:roomId" element={user ? <RoomWorkspace /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to={user ? '/workspace' : '/login'} replace />} />
    </Routes>
  );
}

function App(): React.JSX.Element {
  const { i18n } = useTranslation();
  const english = i18n.resolvedLanguage?.startsWith('en') ?? false;
  React.useLayoutEffect(() => {
    document.documentElement.lang = english ? 'en-US' : 'zh-CN';
  }, [english]);
  useButtonCooldown();
  console.log('🎯 App component rendering...');

  try {
    return (
      <ConfigProvider locale={english ? enUS : zhCN} theme={english ? englishTheme : defaultTheme}>
        <AuthProvider>
          <Router>
            <div className="app-frame">
              <MouseThroughNotice>
                <WorkspaceRoutes />
              </MouseThroughNotice>
            </div>
          </Router>
        </AuthProvider>
      </ConfigProvider>
    );
  } catch (error) {
    console.error('❌ Error in App component:', error);
    return (
      <div style={{ padding: '20px', color: 'red', backgroundColor: '#ffe6e6' }}>
        <h2>❌ Application Error</h2>
        <p>Error: {error instanceof Error ? error.message : String(error)}</p>
        <button onClick={() => window.location.reload()}>Reload Application</button>
      </div>
    );
  }
}

export default App;
