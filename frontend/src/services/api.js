import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
})

const MAX_RETRIES = 2
const RETRY_DELAY_MS = 800

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error
    const url = config?.url || ''

    // Auth failures → clear storage and go to login
    if (response && response.status === 401) {
      const isAuthRequest =
        url.includes('/auth/login') || url.includes('/auth/signup')
      if (!isAuthRequest) {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        window.location.href = '/login'
      }
      return Promise.reject(error)
    }

    // Retry on transient network errors (5xx, ECONNREFUSED, timeouts)
    const isTransient =
      !response ||
      response.status >= 500 ||
      error.code === 'ECONNREFUSED' ||
      error.code === 'ETIMEDOUT'

    if (
      isTransient &&
      !config.__retries &&
      config.method !== 'post' && // avoid duplicating state-changing writes
      config.method !== 'put' &&
      config.method !== 'delete'
    ) {
      config.__retries = 1
      await sleep(RETRY_DELAY_MS)
      return api.request(config)
    }

    return Promise.reject(error)
  }
)

export default api
