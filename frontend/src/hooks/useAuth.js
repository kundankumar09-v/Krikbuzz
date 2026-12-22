import { useStore } from '../store/useStore'

export const useAuth = () => {
  const { token, user, setAuth, logout } = useStore()

  const login = async (email, password, name) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    })
    if (!response.ok) throw new Error('Login failed')
    const data = await response.json()
    setAuth(data.token, data.user)
    return data
  }

  const signup = async (email, password, name) => {
    const response = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    })
    if (!response.ok) throw new Error('Signup failed')
    const data = await response.json()
    setAuth(data.token, data.user)
    return data
  }

  return {
    token,
    user,
    isAuthenticated: !!token,
    isAdmin: user?.role === 'ADMIN',
    login,
    signup,
    logout,
  }
}