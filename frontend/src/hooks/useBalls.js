import { useEffect, useState } from 'react'
import api from '../services/api'

export const useBalls = (matchId, since = 0) => {
  const [balls, setBalls] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchBalls = async () => {
    try {
      const response = await api.get(`/matches/${matchId}/balls`, {
        params: { since },
      })
      setBalls(response.data?.balls || [])
    } catch (error) {
      console.error('Failed to fetch balls', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBalls()
  }, [matchId, since])

  return { balls, loading, refetch: fetchBalls }
}