import { useEffect, useState } from 'react'
import api from '../services/api'
import { formatOvers, formatRunRate } from '../utils/scorecard'

function overChipStyle(ball) {
  if (ball.wicket) return 'bg-rose-500 text-white border-rose-400'
  if (ball.isLegal === false) return 'bg-amber-500/20 text-amber-300 border-amber-400/50'
  if (ball.runs === 6) return 'bg-amber-400 text-emerald-950 border-amber-300'
  if (ball.runs === 4) return 'bg-sky-500 text-white border-sky-400'
  if (ball.runs === 0) return 'bg-white/10 text-white/60 border-white/15'
  return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
}

function overChipLabel(ball) {
  if (ball.wicket) return 'W'
  if (ball.isLegal === false) return `${ball.runs}*`
  return String(ball.runs)
}

export default function Scoreboard({ matchId, recentBalls = [] }) {
  const [scorecard, setScorecard] = useState(null)
  const [match, setMatch] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!matchId) return
    let cancelled = false

    setLoading(true)
    setScorecard(null)
    setMatch(null)

    const fetchScorecard = async () => {
      const [scoreResult, matchResult] = await Promise.allSettled([
        api.get(`/matches/${matchId}/scorecard`),
        api.get(`/matches/${matchId}`),
      ])
      if (cancelled) return

      if (scoreResult.status === 'fulfilled') {
        setScorecard(scoreResult.value.data)
      } else {
        console.error('Scoreboard fetch failed', scoreResult.reason)
      }

      if (matchResult.status === 'fulfilled') {
        setMatch(matchResult.value.data)
      }

      setLoading(false)
    }

    fetchScorecard()
    const timer = setInterval(fetchScorecard, 3000)
    const handleBall = () => fetchScorecard()
    window.addEventListener('krikbuzz-ball', handleBall)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('krikbuzz-ball', handleBall)
    }
  }, [matchId])

  if (loading) {
    return (
      <div data-testid="scoreboard" className="glass-card">
        <div className="flex justify-between items-center mb-4">
          <div className="h-4 w-28 rounded bg-white/10 animate-pulse" />
          <div className="h-6 w-16 rounded-full bg-white/10 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (!scorecard) {
    return (
      <div data-testid="scoreboard" className="glass-card">
        <h2 className="card-title mb-2">Scorecard</h2>
        <p className="text-white/50 text-sm">No match data available yet.</p>
      </div>
    )
  }

  if (!scorecard.scorecardAvailable) {
    return (
      <div data-testid="scoreboard" className="glass-card">
        <h2 className="card-title mb-2">Live scorecard</h2>
        <p className="text-white/50 text-sm">
          Waiting for a verified score from the live cricket data provider.
        </p>
      </div>
    )
  }

  const isSimulator = scorecard.dataSource === 'simulator'
  const statusText = String(
    scorecard.status || scorecard.matchStatus || match?.status || scorecard.providerStatus || ''
  )
  const formatText = String(match?.format || match?.matchType || scorecard.format || '')
  const defaultMaxOvers = /odi/i.test(formatText) ? 50 : /test/i.test(formatText) ? null : 20
  const maxOvers =
    Number(scorecard.totalOvers || scorecard.maxOvers || match?.totalOvers || match?.maxOvers) ||
    defaultMaxOvers
  const oversValue = Number(formatOvers(scorecard.overs))

  const isCompleted =
    Boolean(scorecard.isCompleted || scorecard.matchEnded || match?.isCompleted) ||
    /end|complet|result|final|finish|won|tie|draw|abandon|cancel/i.test(statusText) ||
    (maxOvers != null &&
      Number(scorecard.currentInnings) === 2 &&
      Number.isFinite(oversValue) &&
      oversValue >= maxOvers)

  const badgeLabel = isCompleted
    ? isSimulator
      ? 'Demo • Done'
      : 'Completed'
    : isSimulator
      ? 'Demo'
      : scorecard.providerStatus === 'lagging'
        ? 'Delayed'
        : 'Live'

  const badgeClass = isCompleted
    ? 'border-white/20 text-white/70 bg-white/5'
    : isSimulator
      ? 'border-amber-400/30 text-amber-300'
      : ''

  const dotClass = isCompleted
    ? 'bg-slate-400'
    : isSimulator
      ? 'bg-amber-400'
      : 'bg-emerald-400 live-dot'

  const thisOverBalls = recentBalls
    .filter((b) => b.innings === scorecard.currentInnings && b.over === scorecard.currentOver)
    .sort((a, b) => a.seq - b.seq)
    .slice(-10)

  const isMissingProviderBalls =
    !isSimulator && Number(scorecard.ballsInCurrentOver) > 0 && thisOverBalls.length === 0

  return (
    <div
      data-testid="scoreboard"
      aria-label={isCompleted ? 'Final scorecard' : 'Live scorecard'}
      className="glass-card relative overflow-hidden animate-slide-up"
    >
      {/* Subtle broadcast accent line */}
      <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-emerald-400 via-amber-300/70 to-transparent" />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-2.5">
          <h2 className="card-title">
            {isSimulator ? 'Simulated Scorecard' : isCompleted ? 'Final Scorecard' : 'Live Scorecard'}
          </h2>
          <span className="text-xs text-white/45">•</span>
          <span className="text-xs font-medium text-emerald-200/80">
            Innings {scorecard.currentInnings} • Over {scorecard.currentOver}
          </span>
        </div>
        <span className={`live-badge ${badgeClass}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          {badgeLabel}
        </span>
      </div>

      {/* Main Broadcast Score Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="col-span-2 lg:col-span-2 rounded-xl bg-black/25 border border-white/10 px-4 py-3.5 flex items-baseline justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/60 mb-1">
              Total Score
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight">
                {scorecard.runs}
              </span>
              <span className="text-2xl sm:text-3xl font-bold text-white/40">/</span>
              <span className="text-2xl sm:text-3xl font-bold text-rose-400">
                {scorecard.wickets}
              </span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45 mb-1">
              Overs
            </div>
            <div className="text-xl sm:text-2xl font-bold text-emerald-100 tabular-nums">
              {formatOvers(scorecard.overs)}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-black/20 border border-white/10 px-4 py-3.5 flex flex-col justify-between">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
            Run Rate
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums mt-1">
            {formatRunRate(scorecard.runRate)}
          </div>
        </div>

        <div className="rounded-xl bg-black/20 border border-white/10 px-4 py-3.5 flex flex-col justify-between">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
            This Over
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
            {scorecard.ballsInCurrentOver}<span className="text-base text-white/40 font-medium">/6</span>
          </div>
        </div>
      </div>

      {/* Ball-by-ball current over pill strip */}
      <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45 mr-1">
            Over {scorecard.currentOver}:
          </span>
          {thisOverBalls.length === 0 ? (
            <span className="text-xs text-white/40 italic">
              {isCompleted
                ? 'Match complete — no deliveries recorded for this over.'
                : isMissingProviderBalls
                  ? 'Score synced — ball-by-ball details unavailable from provider.'
                  : 'Waiting for first delivery...'}
            </span>
          ) : (
            thisOverBalls.map((ball) => (
              <span
                key={ball.seq}
                title={`O${ball.over}.${ball.ballNumber} • ${ball.batsman} vs ${ball.bowler} (${ball.runs} run${ball.runs !== 1 ? 's' : ''})`}
                className={`inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-full text-xs font-bold border tabular-nums ${overChipStyle(ball)}`}
              >
                {overChipLabel(ball)}
              </span>
            ))
          )}
        </div>
        <span className="text-[11px] text-white/40 hidden sm:inline">
          * Extra delivery (WD/NB)
        </span>
      </div>
    </div>
  )
}
