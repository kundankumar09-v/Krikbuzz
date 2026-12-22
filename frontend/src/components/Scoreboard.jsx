import { useEffect, useState } from 'react'
import api from '../services/api'
import { formatOvers, formatRunRate } from '../utils/scorecard'

export default function Scoreboard({ matchId }) {
  const [scorecard, setScorecard] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchScorecard = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/scorecard`)
        setScorecard(res.data)
      } catch (err) {
        console.error('Scoreboard fetch failed', err)
      } finally {
        setLoading(false)
      }
    }

    fetchScorecard()
    const timer = setInterval(fetchScorecard, 3000)
    return () => clearInterval(timer)
  }, [matchId])

  if (loading) {
    return (
      <div className="card">
        <div className="flex justify-between items-center mb-2">
          <h2 className="font-semibold text-cricket-light">Scorecard</h2>
          <span className="animate-pulse text-xs text-cricket-light/50">Loading...</span>
        </div>
        <div className="grid grid-cols-4 gap-4 text-center">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 rounded bg-white/10 animate-pulse"></div>
          ))}
        </div>
      </div>
    )
  }

  if (!scorecard) {
    return (
      <div className="card">
        <h2 className="font-semibold text-cricket-light mb-2">Scorecard</h2>
        <p className="text-cricket-light/50 text-sm">No data available</p>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-semibold text-cricket-light">Scorecard</h2>
        <span className="text-xs bg-cricket-green/20 text-cricket-green px-2 py-1 rounded border border-cricket-green/30">
          LIVE
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <div className="text-center">
          <div className="text-xs text-white/50 uppercase tracking-wider">Runs</div>
          <div className="text-2xl font-bold text-white">{scorecard.runs}</div>
        </div>
        <div className="text-center">
          <div className="text-xs text-white/50 uppercase tracking-wider">Wickets</div>
          <div className="text-2xl font-bold text-red-400">{scorecard.wickets}</div>
        </div>
        <div className="text-center">
          <div className="text-xs text-white/50 uppercase tracking-wider">Overs</div>
          <div className="text-2xl font-bold text-white">{formatOvers(scorecard.overs)}</div>
        </div>
        <div className="text-center">
          <div className="text-xs text-white/50 uppercase tracking-wider">Run Rate</div>
          <div className="text-2xl font-bold text-cricket-green">{formatRunRate(scorecard.runRate)}</div>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm text-white/70 pt-2 border-t border-white/10">
        <span>Innings {scorecard.currentInnings}</span>
        <span>Over {scorecard.currentOver}</span>
        <span>{scorecard.ballsInCurrentOver} balls</span>
      </div>
    </div>
  )
}