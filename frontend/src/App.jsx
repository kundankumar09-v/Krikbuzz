import { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import 'react-hot-toast/dist/react-hot-toast.css'
import LoginPage from './pages/LoginPage'
import MatchCenter from './pages/MatchCenter'
import { useStore } from './store/useStore'

function App() {
  const { token } = useStore()

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-cricket-dark">
        <div className="fixed top-0 right-0 z-50">
          {toast()}
        </div>
        <Routes>
          <Route path="/login" element={token ? <Navigate to="/" replace /> : <LoginPage />} />
          <Route path="/" element={token ? <MatchCenter /> : <Navigate to="/login" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}

export default App