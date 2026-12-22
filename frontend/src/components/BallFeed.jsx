import { useEffect, useState, useRef } from 'react'
import api from '../services/api'

export default function BallFeed({ matchId, lastSeq, setLastSeq }) {
  const [balls, setBalls] = useState([])
  const [loading, setLoading] = useState(true)
  const feedRef = useRef(null)

  useEffect(() => {
    const fetchBalls = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/balls`, {
          params: { since: lastSeq || 0 },
        })
        const newBalls = res.data || []
        if (newBalls.length > 0) {
          setBalls((prev) => [...prev, ...newBalls])
          setLastSeq(newBalls[newBalls.length - 1].seq)
        }
      } catch (err) {
        console.error('Ball feed fetch failed', err)
      } finally {
        setLoading(false)
      }
    }

    fetchBalls()
    const timer = setInterval(fetchBalls, 3000)
    return () => clearInterval(timer)
  }, [matchId, lastSeq])

  // Listen for real-time WS balls
  useEffect(() => {
    const handleBall = (e) => {
      const ball = e.detail
      setBalls((prev) => {
        const exists = prev.some((b) => b.seq === ball.seq)
        if (exists) return prev
        return [ball, ...prev]
      })
      setLastSeq(ball.seq)
      if (feedRef.current) {
        feedRef.current.scrollTop = 0
      }
    }

    window.addEventListener('krikbuzz-ball', handleBall)
    return () => window.removeEventListener('krikbuzz-ball', handleBall)
  }, [setLastSeq])

  if (loading) {
    return (
      <div className="card">
        <h2 className="font-semibold text-cricket-light mb-3">Ball by Ball</h2>
        <div className="h-32 flex items-center justify-center text-cricket-light/50 text-sm">
          Loading balls...
        </div>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="flex justify-between items-center mb-3">
        <h2 className="font-semibold text-cricket-light">Ball by Ball</h2>
        <span className="text-xs text-cricket-light/50">{balls.length} balls</span>
      </div>
      <div ref={feedRef} className="max-h-[400px] overflow-y-auto space-y-2">
        {balls.length === 0 ? (
          <div className="text-center py-8 text-cricket-light/50 text-sm">
            No balls yet. The match is about to start...
          </div>
        ) : (
          balls.map((ball) => (
            <div
              key={ball.seq}
              className={`flex justify-between items-start gap-3 p-3 rounded-lg border border-white/10 bg-white/5 ${
                ball.wicket ? 'border-red-500/30 bg-red-500/10' : ''
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-bold text-cricket-green">
                    O{ball.over}.{ball.ballNumber}
                  </span>
                  {ball.isLegal === false && (
                    <span className="text-xs text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded">
                      {ball.wicket ? 'W' : 'WD/NB'}
                    </span>
                  )}
                  {ball.wicket && (
                    <span className="text-xs text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">
                      WICKET
                    </span>
                  )}
                </div>
                <div className="text-sm text-white">
                  {ball.batsman} <span className="text-white/50">b</span> {ball.bowler}
                </div>
                <div className="text-xs text-cricket-light/70 mt-1">
                  {ball.runs} run{ball.runs !== 1 ? 's' : ''}
                </div>
              </div>
              {ball.commentary && (
                <div className="text-xs italic text-cricket-light/60 max-w-[200px]">
                  "{ball.commentary}"
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}