import { useEffect, useState, useRef } from 'react'
import api from '../services/api'

function mergeAndSortBalls(existing, incoming) {
  const map = new Map()
  for (const b of existing) {
    map.set(b.seq, b)
  }
  for (const b of incoming) {
    const prev = map.get(b.seq)
    map.set(b.seq, prev ? { ...prev, ...b, commentary: b.commentary || prev.commentary } : b)
  }
  return Array.from(map.values()).sort((a, b) => b.seq - a.seq)
}

function outcomeBadge(ball) {
  if (ball.wicket) {
    return { label: 'W', cls: 'bg-rose-500 text-white border-rose-400 shadow-rose-950/60' }
  }
  if (ball.isLegal === false) {
    return { label: `${ball.runs}*`, cls: 'bg-amber-500/20 text-amber-300 border-amber-400/50' }
  }
  if (ball.runs === 6) {
    return { label: '6', cls: 'bg-amber-400 text-emerald-950 border-amber-300 shadow-amber-950/40' }
  }
  if (ball.runs === 4) {
    return { label: '4', cls: 'bg-sky-500 text-white border-sky-400 shadow-sky-950/40' }
  }
  if (ball.runs === 0) {
    return { label: '•', cls: 'bg-white/10 text-white/60 border-white/15' }
  }
  return { label: String(ball.runs), cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35' }
}

export default function BallFeed({ matchId, lastSeq, setLastSeq, onBallsChange }) {
  const [balls, setBalls] = useState([])
  const [loading, setLoading] = useState(true)
  const [visibleCount, setVisibleCount] = useState(18)
  const lastSeqRef = useRef(lastSeq || 0)

  useEffect(() => {
    lastSeqRef.current = lastSeq || 0
  }, [lastSeq])

  useEffect(() => {
    onBallsChange?.(balls)
  }, [balls, onBallsChange])

  useEffect(() => {
    let active = true

    const fetchBalls = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/balls`, {
          params: { since: lastSeqRef.current || 0 },
        })
        const newBalls = res.data?.balls || []
        if (!active) return
        if (newBalls.length > 0) {
          setBalls((prev) => mergeAndSortBalls(prev, newBalls))
          const maxSeq = Math.max(...newBalls.map((b) => b.seq))
          if (maxSeq > lastSeqRef.current) {
            lastSeqRef.current = maxSeq
            setLastSeq(maxSeq)
          }
        }
      } catch (err) {
        console.error('Ball feed fetch failed', err)
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchBalls()
    const timer = setInterval(fetchBalls, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [matchId, setLastSeq])

  useEffect(() => {
    const handleBall = (e) => {
      const ball = e.detail
      if (!ball || typeof ball.seq !== 'number') return
      setBalls((prev) => mergeAndSortBalls(prev, [ball]))
      if (ball.seq > lastSeqRef.current) {
        lastSeqRef.current = ball.seq
        setLastSeq(ball.seq)
      }
    }

    const handleCommentary = (e) => {
      const { seq, commentary } = e.detail || {}
      if (typeof seq !== 'number' || !commentary) return
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary } : b))
      )
    }

    window.addEventListener('krikbuzz-ball', handleBall)
    window.addEventListener('krikbuzz-commentary', handleCommentary)
    return () => {
      window.removeEventListener('krikbuzz-ball', handleBall)
      window.removeEventListener('krikbuzz-commentary', handleCommentary)
    }
  }, [setLastSeq])

  const visibleBalls = balls.slice(0, visibleCount)

  if (loading) {
    return (
      <div className="card">
        <h2 className="card-title mb-4">Ball by Ball</h2>
        <div className="space-y-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="ball-feed"
      className="glass-card animate-slide-up"
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="card-title">Ball by Ball</h2>
        <span className="text-xs font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/20 px-2.5 py-0.5 rounded-full tabular-nums tracking-wider">
          {balls.length} balls
        </span>
      </div>

      {balls.length === 0 ? (
        <div className="text-center py-10 text-white/45 text-sm">
          No deliveries yet. The match is about to start...
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            {visibleBalls.map((ball) => {
              const badge = outcomeBadge(ball)
              return (
                <div
                  data-testid="ball-item"
                  key={ball.seq}
                  className={`flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl border transition-colors ${
                    ball.wicket
                      ? 'border-rose-500/35 bg-rose-500/10'
                      : ball.runs === 6
                      ? 'border-amber-400/25 bg-amber-400/[0.06]'
                      : ball.runs === 4
                      ? 'border-sky-400/25 bg-sky-400/[0.05]'
                      : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 sm:w-[230px] shrink-0">
                    <div
                      className={`w-10 h-10 rounded-full border flex items-center justify-center text-sm font-extrabold shrink-0 shadow-md tabular-nums ${badge.cls}`}
                    >
                      {badge.label}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-emerald-300 tabular-nums">
                          {ball.over}.{ball.ballNumber}
                        </span>
                        <span className="text-[10px] text-white/40 uppercase">
                          Inn {ball.innings}
                        </span>
                        {ball.isLegal === false && (
                          <span className="text-[10px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.2 rounded">
                            WD/NB
                          </span>
                        )}
                        {ball.wicket && (
                          <span className="text-[10px] font-semibold text-rose-300 bg-rose-500/20 border border-rose-400/30 px-1.5 py-0.2 rounded">
                            OUT
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-medium text-white truncate mt-0.5">
                        {ball.batsman} <span className="text-white/40 font-normal">vs</span> {ball.bowler}
                      </div>
                      <div className="text-[11px] text-white/50">
                        {ball.runs} run{ball.runs !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>

                  {ball.commentary ? (
                    <p className="text-xs sm:text-[13px] leading-relaxed text-emerald-50/75 italic sm:border-l sm:border-white/10 sm:pl-4 flex-1">
                      &ldquo;{ball.commentary}&rdquo;
                    </p>
                  ) : (
                    <p className="text-xs text-white/30 italic sm:border-l sm:border-white/10 sm:pl-4 flex-1">
                      Generating commentary...
                    </p>
                  )}
                </div>
              )
            })}
          </div>

          {balls.length > visibleCount && (
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 50)}
                className="cricket-btn-outline text-xs px-4 py-1.5"
              >
                Show more (+50)
              </button>
              {balls.length > visibleCount && balls.length <= 500 && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(balls.length)}
                  className="cricket-btn-outline text-xs px-4 py-1.5 opacity-70 hover:opacity-100"
                >
                  Show all {balls.length}
                </button>
              )}
            </div>
          )}
          {visibleCount > 18 && (
            <div className="mt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount(18)}
                className="text-[10px] text-white/30 hover:text-white/60 transition-colors uppercase tracking-wider font-bold"
              >
                Collapse to latest
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
