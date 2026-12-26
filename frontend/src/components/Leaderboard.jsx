import { useEffect, useState, useCallback } from 'react'
import api from '../services/api'

function rankStyle(index) {
  if (index === 0) return 'bg-amber-400 text-emerald-950'
  if (index === 1) return 'bg-slate-300 text-slate-900'
  if (index === 2) return 'bg-amber-700 text-amber-100'
  return 'bg-white/10 text-white/70'
}

export default function Leaderboard({ matchId }) {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await api.get(`/matches/${matchId}/leaderboard`)
      setEntries(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      console.error('Leaderboard fetch failed', err)
    } finally {
      setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    fetchLeaderboard()
    const timer = setInterval(fetchLeaderboard, 5000)
    return () => clearInterval(timer)
  }, [fetchLeaderboard])

  useEffect(() => {
    const handleScored = () => fetchLeaderboard()
    window.addEventListener('krikbuzz-prediction-scored', handleScored)
    return () => window.removeEventListener('krikbuzz-prediction-scored', handleScored)
  }, [fetchLeaderboard])

  if (loading) {
    return (
      <div className="card">
        <h2 className="card-title mb-3">Leaderboard</h2>
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="leaderboard"
      className="glass-card animate-slide-up"
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="card-title">Leaderboard</h2>
        <span className="text-[11px] text-white/40">{entries.length} ranked</span>
      </div>

      {entries.length === 0 ? (
        <div className="text-center py-5 text-white/45 text-xs bg-black/15 rounded-xl border border-dashed border-white/10">
          No scored predictions yet. Be the first!
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((entry, index) => (
            <div
              key={entry.userId}
              className="flex justify-between items-center px-3 py-2 rounded-xl bg-black/20 border border-white/10"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${rankStyle(index)}`}>
                  {index + 1}
                </span>
                <span className="text-sm font-medium text-white truncate">{entry.name}</span>
              </div>
              <span className="text-sm font-bold text-emerald-400 tabular-nums shrink-0">
                {entry.totalPoints} <span className="text-[10px] font-medium text-white/40">pts</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
