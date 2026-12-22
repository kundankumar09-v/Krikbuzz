import { useState, useEffect } from 'react'
import api from '../services/api'
import { cricketBtn, cricketBtnOutline } from '../components/ui'
import { bucketLabel } from '../utils/scorecard'
import { toast } from 'react-hot-toast'

export default function PredictionBox({ matchId, user }) {
  const [buckets, setBuckets] = useState([
    { value: '0-5', label: '0-5', selected: false },
    { value: '6-10', label: '6-10', selected: false },
    { value: '11+', label: '11+', selected: false },
  ])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [myPrediction, setMyPrediction] = useState(null)
  const [overLocked, setOverLocked] = useState(false)

  useEffect(() => {
    fetchMyPrediction()
  }, [matchId, user?.id])

  const fetchMyPrediction = async () => {
    if (!user?.id) return
    try {
      const res = await api.get(`/matches/${matchId}/predictions`, {
        // This endpoint doesn't exist yet, but we'll handle it
      })
    } catch (err) {
      // Predictions for over endpoint not implemented yet, skip
    }
  }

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
      // We need to know current innings and over - fetch from scoreboard
      const scoreRes = await api.get(`/matches/${matchId}/scorecard`)
      const scorecard = scoreRes.data

      const res = await api.post(`/matches/${matchId}/predictions`, {
        innings: scorecard.currentInnings,
        over: scorecard.currentOver,
        bucket,
      })

      setBuckets((b) => b.map((b) => ({ ...b, selected: b.value === bucket })))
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
    <div className="card">
      <h2 className="font-semibold text-cricket-light mb-3">Predict Next Over</h2>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm mb-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 mb-3">
        {buckets.map((b) => (
          <button
            key={b.value}
            onClick={() => submitPrediction(b.value)}
            disabled={loading || overLocked}
            className={`cricket-btn-outline py-3 text-sm font-bold ${b.selected ? 'bg-cricket-green border-cricket-green' : ''}`}
          >
            {bucketLabel(b.value)}
          </button>
        ))}
      </div>

      {myPrediction && (
        <div className="pt-3 border-t border-white/10">
          <div className="text-xs text-cricket-green font-medium mb-1">
            ✓ Your prediction: {bucketLabel(myPrediction.bucket)}
          </div>
          {myPrediction.points != null && (
            <div className="text-xs text-cricket-light/70">
              Points earned: {myPrediction.points}
            </div>
          )}
        </div>
      )}

      {!myPrediction && !error && (
        <p className="text-xs text-cricket-light/50 text-center">
          Predict how many runs will be scored in the upcoming over
        </p>
      )}
    </div>
  )
}