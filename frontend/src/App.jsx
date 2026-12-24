import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import MatchCenter from './pages/MatchCenter'
import { useStore } from './store/useStore'

function App() {
  const { token } = useStore()

  return (
    <BrowserRouter>
      <div className="min-h-screen">
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: '#0d2b22',
              color: '#ecfdf5',
              border: '1px solid rgba(52, 211, 153, 0.25)',
              borderRadius: '12px',
              fontSize: '13px',
            },
          }}
        />
        <Routes>
          {/* Public landing page with login/signup */}
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={token ? <Navigate to="/match" replace /> : <LoginPage />} />

          {/* Protected match centre */}
          <Route path="/match" element={token ? <MatchCenter /> : <Navigate to="/" replace />} />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}

export default App
