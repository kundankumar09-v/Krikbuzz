import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import { toast } from 'react-hot-toast'

const BUCKETS = [
  { value: '0-5', label: '0–5', sub: 'Low' },
  { value: '6-10', label: '6–10', sub: 'Steady' },
  { value: '11+', label: '11+', sub: 'Big Over' },
]

export default function PredictionBox({ matchId, user }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [myPrediction, setMyPrediction] = useState(null)
  const [overLocked, setOverLocked] = useState(false)
  const [target, setTarget] = useState({ innings: 1, over: 1 })

  const fetchPredictionState = useCallback(async () => {
    if (!user?.id) return
    try {
      const [scoreRes, matchRes] = await Promise.all([
        api.get(`/matches/${matchId}/scorecard`),
        api.get(`/matches/${matchId}`),
      ])
      const scorecard = scoreRes.data
      const match = matchRes.data
      const innings = scorecard.currentInnings || 1
      const over = scorecard.currentOver || 1
      setTarget({ innings, over })

      const lockedOvers = match?.lockedOvers || []
      setOverLocked(lockedOvers.includes(`${innings}-${over}`))

      const predRes = await api.get(`/matches/${matchId}/predictions`, {
        params: { innings, over },
      })
      const list = Array.isArray(predRes.data) ? predRes.data : []
      setMyPrediction(list[0] || null)
    } catch (err) {
      console.error('Failed to load prediction state', err)
    }
  }, [matchId, user?.id])

  useEffect(() => {
    fetchPredictionState()
    const timer = setInterval(fetchPredictionState, 5000)
    return () => clearInterval(timer)
  }, [fetchPredictionState])

  useEffect(() => {
    const handleScored = () => fetchPredictionState()
    const handleBall = () => fetchPredictionState()
    window.addEventListener('krikbuzz-prediction-scored', handleScored)
    window.addEventListener('krikbuzz-ball', handleBall)
    return () => {
      window.removeEventListener('krikbuzz-prediction-scored', handleScored)
      window.removeEventListener('krikbuzz-ball', handleBall)
    }
  }, [fetchPredictionState])

  const submitPrediction = async (bucket) => {
    if (!user?.id) {
      toast.error('Please log in to predict')
      return
    }
    if (overLocked) {
      toast.error('Predictions are locked for this over')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await api.post(`/matches/${matchId}/predictions`, {
        innings: target.innings,
        over: target.over,
        bucket,
      })
      setMyPrediction(res.data)
      toast.success('Prediction saved!')
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to submit prediction'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      data-testid="prediction-box"
      className="glass-card animate-slide-up"
    >
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <h2 className="card-title">Predict Over</h2>
        <span className="text-[11px] font-medium text-emerald-200/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full tabular-nums">
          Inn {target.innings} • Ov {target.over}
        </span>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {BUCKETS.map((b) => {
          const isSelected = myPrediction?.bucket === b.value
          return (
            <button
              key={b.value}
              type="button"
              aria-label={`Predict ${b.label} runs for over ${target.over}`}
              onClick={() => submitPrediction(b.value)}
              disabled={loading || overLocked || !!myPrediction}
              className={`rounded-xl py-3 px-2 border text-center transition-all duration-150 ${isSelected
                  ? 'bg-emerald-500 border-emerald-300 text-emerald-950 shadow-md shadow-emerald-950/40'
                  : 'bg-black/25 border-white/15 text-white hover:border-emerald-400/60 hover:bg-emerald-500/10 disabled:opacity-45 disabled:cursor-not-allowed'
                }`}
            >
              <div className="text-sm font-extrabold leading-tight">{b.label}</div>
              <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-emerald-950/75 font-semibold' : 'text-white/45'}`}>
                {b.sub}
              </div>
            </button>
          )
        })}
      </div>

      {myPrediction ? (
        <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
          <span className="text-emerald-300 font-semibold">
            ✓ Locked: {myPrediction.bucket} runs
          </span>
          {myPrediction.points != null && (
            <span className="text-amber-300 font-bold">+{myPrediction.points} pts</span>
          )}
        </div>
      ) : overLocked ? (
        <p className="mt-3 text-xs text-amber-300/90 text-center bg-amber-500/10 border border-amber-400/20 rounded-lg py-1.5">
          Over in progress — predictions locked
        </p>
      ) : (
        <p className="mt-3 text-[11px] text-white/45 text-center">
          Exact bucket: <span className="text-emerald-300 font-medium">10 pts</span> • Adjacent: <span className="text-emerald-300 font-medium">3 pts</span>
        </p>
      )}

      {/* Prediction Streak / Bonus Hint */}
      <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-white/60">
        <span className="flex items-center gap-1.5 text-amber-400/90 font-medium">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          Streak Bonus: +5 pts for 3 correct overs!
        </span>
        <span className="text-emerald-400 font-semibold">Exact: 10 pts</span>
      </div>
    </div>
  )
}
