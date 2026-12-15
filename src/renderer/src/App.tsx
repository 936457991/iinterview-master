import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useButtonCooldown } from './hooks/useActionGuard'
import { AuthProvider } from './contexts/AuthContext'
import { useAuth } from './contexts/useAuth'
import Login from './components/Login'
import MouseThroughNotice from './components/MouseThroughNotice'
import RoomWorkspace from './components/RoomWorkspace'

function WorkspaceRoutes(): React.JSX.Element {
  const { user } = useAuth()
  const workspace = user ? <RoomWorkspace /> : <Navigate to="/login" replace />
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/workspace" replace /> : <Login />} />
      <Route path="/workspace" element={workspace} />
      <Route path="/room/:roomId" element={workspace} />
      <Route path="*" element={<Navigate to={user ? '/workspace' : '/login'} replace />} />
    </Routes>
  )
}

export default function App(): React.JSX.Element {
  useButtonCooldown()
  return (
    <AuthProvider>
      <HashRouter>
        <div className="app-frame">
          <MouseThroughNotice>
            <WorkspaceRoutes />
          </MouseThroughNotice>
        </div>
      </HashRouter>
    </AuthProvider>
  )
}
