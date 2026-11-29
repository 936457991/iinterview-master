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
import Dashboard from './components/Dashboard';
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

// Protected Route Component
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  console.log('🛡️ ProtectedRoute - loading:', loading, 'user:', !!user);

  if (loading) {
    console.log('⏳ ProtectedRoute showing loading...');
    return <div style={{ padding: '20px' }}>Loading authentication...</div>;
  }

  if (user) {
    console.log('✅ ProtectedRoute - user authenticated, showing children');
    return <>{children}</>;
  } else {
    console.log('🚫 ProtectedRoute - no user, redirecting to login');
    return <Navigate to="/login" replace />;
  }
};

// Public Route Component (redirect to dashboard if already logged in)
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  console.log('🌐 PublicRoute - loading:', loading, 'user:', !!user);

  if (loading) {
    console.log('⏳ PublicRoute showing loading...');
    return <div style={{ padding: '20px' }}>Loading authentication...</div>;
  }

  if (user) {
    console.log('✅ PublicRoute - user authenticated, redirecting to dashboard');
    return <Navigate to="/dashboard" replace />;
  } else {
    console.log('🔓 PublicRoute - no user, showing login');
    return <>{children}</>;
  }
};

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
                <Routes>
                  <Route
                    path="/login"
                    element={
                      <PublicRoute>
                        <Login />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/room/:roomId"
                    element={
                      <ProtectedRoute>
                        <RoomWorkspace />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/"
                    element={
                      (() => {
                        console.log('🏠 Root route (/) accessed with HashRouter, redirecting to dashboard');
                        return <Navigate to="/dashboard" replace />;
                      })()
                    }
                  />
                  {/* 添加一个 catch-all 路由用于调试 */}
                  <Route
                    path="*"
                    element={
                      <div style={{ padding: '20px' }}>
                        <h2>🔍 Debug: Unknown Route</h2>
                        <p>Current hash: {window.location.hash}</p>
                        <p>Current pathname: {window.location.pathname}</p>
                        <button onClick={() => window.location.hash = '#/dashboard'}>
                          Go to Dashboard
                        </button>
                      </div>
                    }
                  />
                </Routes>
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
