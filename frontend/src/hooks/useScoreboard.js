import { useEffect, useState } from 'react'
import api from '../services/api'

export const useScoreboard = (matchId) => {
  const [scorecard, setScorecard] = useState(null)
  const [loading, setLoading] = useState(true)

  const fetchScorecard = async () => {
    try {
      const response = await api.get(`/matches/${matchId}/scorecard`)
      setScorecard(response.data)
    } catch (error) {
      console.error('Failed to fetch scorecard', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchScorecard()
    const interval = setInterval(fetchScorecard, 3000)
    return () => clearInterval(interval)
  }, [matchId])

  return { scorecard, loading, refetch: fetchScorecard }
}