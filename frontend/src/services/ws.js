export class MatchWebSocket {
  constructor(matchId, since, onBall, onChat, onPredictionScored, onError, onOpen) {
    this.matchId = matchId
    this.since = since || 0
    this.onBall = onBall
    this.onChat = onChat
    this.onPredictionScored = onPredictionScored
    this.onError = onError
    this.onOpen = onOpen
    this.ws = null
    this.reconnectInterval = null
    this.connect()
  }

  getToken() {
    return localStorage.getItem('token') || ''
  }

  connect() {
    const token = this.getToken()
    const url = `ws://localhost:8080/ws?matchId=${this.matchId}&since=${this.since}&token=${token}`

    try {
      this.ws = new WebSocket(url)

      this.ws.onopen = () => {
        this.onOpen?.()
      }

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (data.type === 'ball' && this.onBall) {
            this.onBall(data)
          } else if (data.type === 'chat' && this.onChat) {
            this.onChat(data)
          } else if (data.type === 'prediction-scored' && this.onPredictionScored) {
            this.onPredictionScored(data)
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

      this.ws.onclose = () => {
        this.ws = null
        // Attempt reconnect after 3 seconds
        this.reconnectInterval = setTimeout(() => {
          this.connect()
        }, 3000)
      }
    } catch (e) {
      this.onError?.(e)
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
    if (this.reconnectInterval) {
      clearTimeout(this.reconnectInterval)
    }
    if (this.ws) {
      this.ws.close()
    }
  }
}