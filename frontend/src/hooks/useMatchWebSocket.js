import { useEffect, useRef } from 'react'
import { MatchWebSocket } from '../services/ws'

export const useMatchWebSocket = (matchId, since, onBall, onChat, onPredictionScored, onError, onOpen) => {
  const wsRef = useRef(null)

  useEffect(() => {
    wsRef.current = new MatchWebSocket(matchId, since, onBall, onChat, onPredictionScored, onError, onOpen)

    return () => {
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [matchId, since, onBall, onChat, onPredictionScored, onError, onOpen])

  return wsRef.current
}