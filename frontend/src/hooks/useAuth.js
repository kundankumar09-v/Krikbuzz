import { useStore } from '../store/useStore'
import api from '../services/api'

export const useAuth = () => {
  const { token, user, setAuth, logout } = useStore()

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password })
      const data = response.data
      setAuth(data.token, data.user)
      return data
    } catch (err) {
      throw new Error(err.response?.data?.error || 'Login failed')
    }
  }

  const signup = async (email, password, name) => {
    try {
      const response = await api.post('/auth/signup', { email, password, name })
      const data = response.data
      setAuth(data.token, data.user)
      return data
    } catch (err) {
      throw new Error(err.response?.data?.error || 'Signup failed')
    }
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
