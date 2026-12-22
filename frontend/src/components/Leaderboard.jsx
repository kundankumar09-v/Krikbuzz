import { useEffect, useState } from 'react'
import api from '../services/api'

export default function Leaderboard({ matchId }) {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchLeaderboard = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/leaderboard`)
        setEntries(res.data || [])
      } catch (err) {
        console.error('Leaderboard fetch failed', err)
      } finally {
        setLoading(false)
      }
    }

    fetchLeaderboard()
    const timer = setInterval(fetchLeaderboard, 5000)
    return () => clearInterval(timer)
  }, [matchId])

  if (loading) {
    return (
      <div className="card">
        <h2 className="font-semibold text-cricket-light mb-3">Leaderboard</h2>
        <div className="h-32 flex items-center justify-center text-cricket-light/50 text-sm">
          Loading...
        </div>
      </div>
    )
  }

  return (
    <div className="card">
      <h2 className="font-semibold text-cricket-light mb-3">Leaderboard</h2>
      <div className="space-y-2">
        {entries.length === 0 ? (
          <div className="text-center py-4 text-cricket-light/50 text-sm">
            No predictions yet
          </div>
        ) : (
          entries.map((entry, index) => (
            <div
              key={entry.userId}
              className="flex justify-between items-center p-2 rounded bg-white/5"
            >
              <div className="flex items-center gap-2">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  index === 0 ? 'bg-cricket-gold text-cricket-dark' : 'bg-white/10 text-white'
                }`}>
                  #{index + 1}
                </span>
                <span className="text-sm font-medium">{entry.name}</span>
              </div>
              <span className="text-sm font-bold text-cricket-green">{entry.totalPoints}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}