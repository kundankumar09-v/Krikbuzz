import { useEffect, useState, useCallback } from 'react'
import api from '../services/api'
import { useStore } from '../store/useStore'
import { Flame } from 'lucide-react'

function rankBadge(index) {
  if (index === 0) return { bg: 'bg-amber-400 text-emerald-950', ring: 'ring-4 ring-amber-400/20' }
  if (index === 1) return { bg: 'bg-slate-300 text-slate-900', ring: 'ring-2 ring-slate-300/20' }
  if (index === 2) return { bg: 'bg-amber-700 text-amber-100', ring: 'ring-2 ring-amber-700/20' }
  return { bg: 'bg-white/10 text-white/70', ring: '' }
}

export default function Leaderboard({ matchId }) {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const { user } = useStore()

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
      <div className="glass-card">
        <h2 className="card-title mb-3">Prediction Leaderboard</h2>
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  const isSameUser = (entry) =>
    Boolean(
      user &&
      ((user.id && entry.userId && String(entry.userId) === String(user.id)) ||
        (user.name && entry.name?.toLowerCase() === user.name.toLowerCase()))
    )

  const topThree = entries.slice(0, 3)
  const userRankIndex = entries.findIndex(isSameUser)
  const userRankEntry = userRankIndex !== -1 ? entries[userRankIndex] : null

  return (
    <div
      data-testid="leaderboard"
      className="glass-card animate-slide-up space-y-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="card-title">Prediction Leaderboard</h2>
          <p className="text-[11px] text-white/45 mt-0.5">Live ranks & fan standing points</p>
        </div>
        <span className="shrink-0 text-[11px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
          {entries.length} Fans Ranked
        </span>
      </div>

      {userRankEntry && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs animate-fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-500 text-emerald-950 font-black flex items-center justify-center text-[11px]">
              #{userRankIndex + 1}
            </span>
            <div className="min-w-0">
              <span className="font-semibold text-emerald-300">Your Standings</span>
              <p className="text-[10px] text-white/50 truncate">Keep predicting overs to climb higher!</p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <span className="font-bold text-emerald-400 text-sm whitespace-nowrap">
              {userRankEntry.totalPoints ?? 0} pts
            </span>
            <div className="text-[10px] text-white/50">{userRankEntry.exactCount ?? 0} exact</div>
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <div className="text-center py-6 text-white/45 text-xs bg-black/20 rounded-xl border border-dashed border-white/10">
          No ranked predictions yet. Make your prediction for the current over!
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top 3 Podium / Highlight Cards */}
          {topThree.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
              {topThree.map((entry, index) => {
                const badge = rankBadge(index)
                const isFirst = index === 0
                const isCurrentUser = isSameUser(entry)
                return (
                  <div
                    key={entry.userId || index}
                    className={`relative min-w-0 px-2.5 py-3.5 rounded-2xl border text-center transition-all ${isFirst
                        ? 'bg-gradient-to-b from-amber-500/10 via-black/40 to-black/60 border-amber-400/40 shadow-lg shadow-amber-500/10'
                        : 'bg-black/30 border-white/10'
                      } ${isCurrentUser ? 'ring-2 ring-emerald-500/50 bg-emerald-500/5' : ''} ${badge.ring}`}
                  >
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shadow ${badge.bg}`}>
                        #{index + 1}
                      </span>
                    </div>

                    <div className="mt-2 w-10 h-10 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center font-bold text-sm text-emerald-300">
                      {entry.name ? entry.name.slice(0, 2).toUpperCase() : 'FAN'}
                    </div>

                    <div className="mt-2 px-1 flex items-center justify-center gap-1 min-w-0 w-full">
                      <span className="text-xs font-bold text-white truncate" title={entry.name}>
                        {entry.name}
                      </span>
                      {isCurrentUser && (
                        <span className="shrink-0 text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded">
                          You
                        </span>
                      )}
                    </div>

                    <div className="text-lg font-black text-emerald-400 mt-1 tabular-nums whitespace-nowrap">
                      {entry.totalPoints ?? 0} <span className="text-[10px] font-normal text-white/50">pts</span>
                    </div>

                    <div className="mt-2 pt-2 border-t border-white/5 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] text-white/50">
                      <span className="whitespace-nowrap">{entry.exactCount ?? 0} exact</span>
                      <span className="whitespace-nowrap">{entry.accuracy ?? 0}% acc</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Table for all entries */}
          <div className="rounded-xl bg-black/25 border border-white/10 overflow-hidden">
            <div className="grid grid-cols-12 px-3 py-2 bg-white/5 text-[11px] font-semibold text-white/50 uppercase tracking-wider">
              <span className="col-span-2">Rank</span>
              <span className="col-span-5">Fan</span>
              <span className="col-span-3 text-right">Points</span>
              <span className="col-span-2 text-right">Streak</span>
            </div>
            <div className="divide-y divide-white/5">
              {entries.map((entry, index) => {
                const isCurrentUser = isSameUser(entry)
                return (
                  <div
                    key={entry.userId || index}
                    className={`grid grid-cols-12 px-3 py-2.5 items-center text-xs transition-colors ${isCurrentUser ? 'bg-emerald-500/15 border-l-2 border-emerald-400' : 'hover:bg-white/5'
                      }`}
                  >
                    <div className="col-span-2 flex items-center gap-1.5">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold ${rankBadge(index).bg}`}>
                        {index + 1}
                      </span>
                    </div>
                    <div className="col-span-5 font-medium text-white pr-2 flex items-center gap-1.5 min-w-0">
                      <span className="truncate" title={entry.name}>
                        {entry.name}
                      </span>
                      {isCurrentUser && (
                        <span className="shrink-0 text-[9px] bg-emerald-500/30 text-emerald-300 px-1.5 py-0.5 rounded font-bold">
                          You
                        </span>
                      )}
                    </div>
                    <div className="col-span-3 text-right font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                      {entry.totalPoints ?? 0} <span className="text-[10px] text-white/40">pts</span>
                    </div>
                    <div className="col-span-2 text-right text-amber-300 font-semibold tabular-nums flex items-center justify-end gap-1">
                      <Flame className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                      {entry.streak ?? 0}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
