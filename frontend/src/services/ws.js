export class MatchWebSocket {
  constructor(matchId, since, onBall, onChat, onPredictionScored, onError, onOpen, onCommentary, onClose) {
    this.matchId = matchId
    this.since = since || 0
    this.onBall = onBall
    this.onChat = onChat
    this.onPredictionScored = onPredictionScored
    this.onError = onError
    this.onOpen = onOpen
    this.onCommentary = onCommentary
    this.onClose = onClose
    this.ws = null
    this.reconnectTimeout = null
    this.reconnectAttempts = 0
    this.maxReconnectAttempts = 10
    this.closed = false
    this.heartbeatInterval = null
    this.connect()
  }

  getToken() {
    return localStorage.getItem('token') || ''
  }

  buildUrl() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = import.meta.env.DEV ? '127.0.0.1:8080' : window.location.host
    const params = new URLSearchParams({
      matchId: this.matchId,
      since: String(this.since || 0),
      token: this.getToken(),
    })
    return `${protocol}//${host}/ws?${params.toString()}`
  }

  connect() {
    if (this.closed) return

    const url = this.buildUrl()

    try {
      this.ws = new WebSocket(url)

      this.ws.onopen = () => {
        this.reconnectAttempts = 0
        this.startHeartbeat()
        this.onOpen?.()
      }

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (data.type === 'ball') {
            if (typeof data.seq === 'number' && data.seq > this.since) {
              this.since = data.seq
            }
            this.onBall?.(data)
          } else if (data.type === 'commentary') {
            this.onCommentary?.(data)
          } else if (data.type === 'chat') {
            this.onChat?.(data)
          } else if (data.type === 'prediction-scored') {
            this.onPredictionScored?.(data)
          } else if (data.type === 'pong') {
            // heartbeat response
          }
        } catch (e) {
          console.error('Failed to parse WS message', e)
        }
      }

      this.ws.onerror = (error) => {
        this.onError?.(error)
      }

      this.ws.onclose = (event) => {
        this.ws = null
        this.stopHeartbeat()
        this.onClose?.()
        // Never reconnect on auth failures — retrying cannot succeed without a valid session.
        if (this.closed) return
        if (event.code === 4000 || event.code === 4001) {
          const err = new Error('Authentication required to connect. Please log in again.')
          err.code = 'WS_AUTH_REQUIRED'
          console.error('WebSocket connection rejected:', event.reason || err.message)
          this.onError?.(err)
          return
        }
        if (!this.closed) {
          this.reconnectWithBackoff()
        }
      }
    } catch (e) {
      this.onError?.(e)
      this.reconnectWithBackoff()
    }
  }

  reconnectWithBackoff() {
    if (this.closed) return
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('WS max reconnect attempts reached')
      this.onError?.(new Error('WebSocket connection lost. Please refresh.'))
      return
    }
    this.reconnectAttempts += 1
    // Exponential backoff: 1s, 2s, 4s, 8s... capped at 30s
    const delayMs = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 30000)
    this.reconnectTimeout = setTimeout(() => {
      this.connect()
    }, delayMs)
  }

  startHeartbeat() {
    this.stopHeartbeat()
    this.heartbeatInterval = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }))
      }
    }, 20000)
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval)
      this.heartbeatInterval = null
    }
  }

  send(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
    }
  }

  ping() {
    this.send({ type: 'ping' })
  }

  close() {
    this.closed = true
    this.stopHeartbeat()
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout)
      this.reconnectTimeout = null
    }
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
  }
}
