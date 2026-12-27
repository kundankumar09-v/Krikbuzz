import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { MatchWebSocket } from '../services/ws'
import api from '../services/api'
import Scoreboard from '../components/Scoreboard'
import BallFeed from '../components/BallFeed'
import PredictionBox from '../components/PredictionBox'
import Leaderboard from '../components/Leaderboard'
import ChatBox from '../components/ChatBox'
import AskTheMatch from '../components/AskTheMatch'
import { useStore } from '../store/useStore'

function formatFixtureStart(startingAt) {
  const date = new Date(startingAt)
  return Number.isNaN(date.getTime())
    ? 'Start time unavailable'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export default function MatchCenter() {
  const { user, logout } = useStore()
  const [liveMatches, setLiveMatches] = useState([])
  const [upcomingMatches, setUpcomingMatches] = useState([])
  const [liveMatchesLoading, setLiveMatchesLoading] = useState(true)
  const [liveDataError, setLiveDataError] = useState('')
  const [selectedFixtureId, setSelectedFixtureId] = useState('')
  const [selectingMatch, setSelectingMatch] = useState(false)
  const [matchId, setMatchId] = useState('')
  const [lastSeq, setLastSeq] = useState(0)
  const [recentBalls, setRecentBalls] = useState([])
  const [wsConnected, setWsConnected] = useState(false)
  const [summary, setSummary] = useState('')
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [mobileTab, setMobileTab] = useState('match')
  const supportsNotifications = typeof window !== 'undefined' && 'Notification' in window
  const [notificationEnabled, setNotificationEnabled] = useState(
    () => supportsNotifications && Notification.permission === 'granted'
  )
  const usingDemoFallback = matchId === 'demo' && liveMatches.length === 0
  const wsEnabled =
    Boolean(import.meta.env?.VITE_WS_URL) ||
    (typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname))

  const toggleWicketNotifications = async () => {
    if (notificationEnabled) {
      setNotificationEnabled(false)
      return
    }
    if (!supportsNotifications) return

    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
      if (permission === 'granted') {
        setNotificationEnabled(true)
      } else {
        toast.error('Wicket notifications were not enabled.')
      }
    } catch (err) {
      console.error('Notification permission request failed:', err)
      toast.error('Could not enable wicket notifications.')
    }
  }

  const wsRef = useRef(null)
  const wsCreatedWithSeq = useRef(0)
  const wsCreatedForMatch = useRef('')

  const handleBallsChange = useCallback((balls) => {
    setRecentBalls(balls)
  }, [])

  const selectLiveMatch = useCallback(async (fixtureId) => {
    if (!fixtureId) return
    setSelectedFixtureId(String(fixtureId))
    setSelectingMatch(true)
    setLiveDataError('')
    setMatchId('')
    setLastSeq(0)
    setRecentBalls([])
    setSummary('')

    try {
      const response = await api.post('/live/matches/select', { fixtureId })
      setMatchId(String(response.data.matchId))
    } catch (err) {
      setLiveDataError(err.response?.data?.error || 'Could not select this live match.')
    } finally {
      setSelectingMatch(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    const fetchLiveMatches = async () => {
      try {
        const response = await api.get('/live/matches')
        if (!active) return
        const nextLive = response.data?.matches || []
        setLiveMatches(nextLive)
        setUpcomingMatches(response.data?.upcomingMatches || [])
        if (response.data?.rateLimited && nextLive.length === 0) {
          setLiveDataError('RapidAPI limit reached — showing the demo simulator instead.')
        } else {
          setLiveDataError('')
        }
      } catch (err) {
        if (!active) return
        setLiveMatches([])
        setUpcomingMatches([])
        setMatchId((current) => current || 'demo')
        setLiveDataError(err.response?.data?.error || 'Live fixtures are unavailable; showing the demo match instead.')
      } finally {
        if (active) setLiveMatchesLoading(false)
      }
    }

    fetchLiveMatches()
    const timer = setInterval(fetchLiveMatches, 30000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!selectedFixtureId && liveMatches.length > 0) {
      selectLiveMatch(liveMatches[0].id)
    } else if (!liveMatchesLoading && liveMatches.length === 0 && !matchId) {
      setMatchId('demo')
    }
  }, [liveMatches, liveMatchesLoading, selectedFixtureId, matchId, selectLiveMatch])

  useEffect(() => {
    if (!user || !matchId || !wsEnabled) {
      setWsConnected(false)
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      return
    }

    if (wsRef.current && wsCreatedForMatch.current === matchId && lastSeq <= wsCreatedWithSeq.current) return

    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }

    const ws = new MatchWebSocket(
      matchId,
      lastSeq,
      (ball) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-ball', { detail: ball }))
        if (ball.wicket) {
          window.dispatchEvent(new CustomEvent('krikbuzz-wicket', { detail: ball }))
        }
      },
      (chat) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-chat', { detail: { ...chat, matchId } }))
      },
      (data) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-prediction-scored', { detail: data }))
      },
      (err) => {
        console.error('WS error', err)
        if (err?.code === 'WS_AUTH_REQUIRED') {
          logout()
          return
        }
      },
      () => {
        setWsConnected(true)
      },
      (commentary) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-commentary', { detail: commentary }))
      },
      () => {
        setWsConnected(false)
      }
    )

    wsRef.current = ws
    wsCreatedWithSeq.current = lastSeq
    wsCreatedForMatch.current = matchId

    return () => {
      ws.close()
      wsRef.current = null
    }
  }, [user, matchId, lastSeq, wsEnabled, logout])

  useEffect(() => {
    if (!notificationEnabled) return
    const handleWicket = (e) => {
      const ball = e.detail
      if (!ball || !ball.wicket) return
      if (Notification.permission !== 'granted') {
        setNotificationEnabled(false)
        return
      }
      const title = `🚨 Wicket! ${ball.batsman} out`
      const body = `${ball.bowler} takes the wicket — ${ball.runs} run${ball.runs !== 1 ? 's' : ''} on the ball.`
      new Notification(title, {
        body,
        icon: '/icon-192.svg',
        badge: '/icon-192.svg',
        tag: `wicket-${ball.seq}`,
        renotify: true,
      })
    }
    window.addEventListener('krikbuzz-wicket', handleWicket)
    return () => window.removeEventListener('krikbuzz-wicket', handleWicket)
  }, [notificationEnabled])

  const handleGenerateSummary = async () => {
    setSummaryLoading(true)
    try {
      const res = await api.post(`/matches/${matchId}/innings-summary`)
      setSummary(res.data?.summary || 'No summary available')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate summary')
    } finally {
      setSummaryLoading(false)
    }
  }

  const connectionHealthy = wsConnected || !wsEnabled
  const connectionLabel = wsConnected ? 'Live Connection' : !wsEnabled ? 'Auto-Sync' : 'Disconnected'

  return (
    <div className="min-h-screen flex flex-col bg-grid relative overflow-hidden">
      {/* Ambient background glow */}
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-10%] w-[30%] h-[30%] bg-teal-500/10 blur-[100px] rounded-full pointer-events-none" />

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-[#040d0b]/80 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto min-h-[5rem] py-2.5 px-4 sm:px-6 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-400 to-teal-600 rounded-2xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform duration-300">
                <span className="text-emerald-950 font-black text-xl">K</span>
              </div>
              <div className="hidden sm:block">
                <h1 className="font-bold text-lg text-white whitespace-nowrap">
                  Krikbuzz <span className="text-emerald-400">Live</span>
                </h1>
                <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black whitespace-nowrap">
                  Match Centre
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap justify-end min-w-0">
            <select
              aria-label="Select live match"
              value={selectedFixtureId}
              onChange={(event) => selectLiveMatch(event.target.value)}
              disabled={liveMatchesLoading || selectingMatch || liveMatches.length === 0}
              className="input-field min-w-[200px] sm:min-w-[260px] max-w-[340px] py-2 pr-8 text-xs truncate"
            >
              <option value="">
                {liveMatchesLoading ? 'Loading live matches...' : usingDemoFallback ? 'Demo match (simulator)' : 'No live matches available'}
              </option>
              {liveMatches.map((match) => (
                <option key={match.id} value={match.id}>
                  {match.name}{match.score ? ` — ${match.score}` : ''}
                </option>
              ))}
            </select>

            {usingDemoFallback && (
              <span className="hidden sm:inline whitespace-nowrap shrink-0 text-[10px] font-black uppercase tracking-widest text-amber-300">
                Demo mode
              </span>
            )}

            <div
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full border flex items-center gap-2 transition-all duration-300 ${connectionHealthy
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${connectionHealthy
                    ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] animate-pulse'
                    : 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]'
                  }`}
              />
              <span className="text-[10px] font-black uppercase tracking-widest">
                {connectionLabel}
              </span>
            </div>

            <div className="h-8 w-px bg-white/5 hidden md:block shrink-0" />

            <div className="flex items-center gap-3 shrink-0 whitespace-nowrap">
              {supportsNotifications && (
                <button
                  type="button"
                  data-testid="wicket-notification-toggle"
                  onClick={toggleWicketNotifications}
                  aria-pressed={notificationEnabled}
                  aria-label={notificationEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
                  className="text-[10px] text-emerald-300 font-bold uppercase tracking-widest hover:text-emerald-200 whitespace-nowrap shrink-0"
                >
                  {notificationEnabled ? 'Alerts on' : 'Wicket alerts'}
                </button>
              )}
              <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
                <p
                  className="hidden md:block text-[10px] text-white/40 font-bold uppercase tracking-widest max-w-[110px] truncate"
                  title={user?.name}
                >
                  {user?.name}
                </p>
                <button
                  type="button"
                  data-testid="logout-button"
                  onClick={logout}
                  className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                >
                  Logout
                </button>
                <div className="w-8 h-8 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 font-bold text-[10px] shrink-0">
                  {user?.name?.charAt(0).toUpperCase()}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-3 sm:px-6 py-4 sm:py-6">
        {!matchId ? (
          <div className="glass-card max-w-2xl mx-auto mt-10 text-center">
            <h2 className="card-title mb-3">Live cricket data</h2>
            <p role={liveDataError ? 'alert' : undefined} className="text-sm text-white/60">
              {selectingMatch
                ? 'Connecting to the selected live match...'
                : liveDataError || (liveMatchesLoading
                  ? 'Loading current fixtures...'
                  : upcomingMatches.length > 0
                    ? 'No matches are live right now. Upcoming fixtures are listed below.'
                    : 'No live or upcoming fixtures are currently available from the provider.')}
            </p>
            {liveDataError.includes('API_TOKEN') || liveDataError.includes('CRICKET_API_KEY') || liveDataError.includes('RAPIDAPI_KEY') ? (
              <p className="mt-3 text-xs text-white/45">
                Add the configured cricket provider API key to backend/.env, then restart the backend.
              </p>
            ) : null}
            {selectedFixtureId && !selectingMatch && (
              <button
                type="button"
                onClick={() => selectLiveMatch(selectedFixtureId)}
                className="cricket-btn mt-5"
              >
                Retry live match
              </button>
            )}
          </div>
        ) : (
          <>
            {usingDemoFallback && liveDataError && (
              <div role="status" className="mb-4 rounded-xl border border-amber-400/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                {liveDataError} The demo simulator is active.
              </div>
            )}
            {/* Mobile Tab Switcher */}
            <div className="lg:hidden flex p-1 rounded-2xl bg-white/5 border border-white/10 mb-6 backdrop-blur-md">
              {['match', 'predict', 'chat'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setMobileTab(tab)}
                  className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all ${mobileTab === tab ? 'bg-emerald-500 text-emerald-950 shadow-lg' : 'text-white/40 hover:text-white'
                    }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Desktop 2-column grid / Mobile tabbed layout */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_390px] gap-8 items-start">
              {/* Primary Column: Scoreboard + Ball Feed + Summary */}
              <div className={`space-y-8 ${mobileTab !== 'match' ? 'hidden lg:block' : 'animate-fade-in'}`}>
                <Scoreboard matchId={matchId} recentBalls={recentBalls} />

                <div className="glass-card">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h2 className="card-title">Match Highlights</h2>
                      <p className="text-white/40 text-xs font-medium">AI-powered key moments</p>
                    </div>
                    <button
                      onClick={handleGenerateSummary}
                      disabled={summaryLoading || !user}
                      className="btn-secondary py-2 px-4 text-[10px] font-black tracking-widest uppercase"
                    >
                      {!user ? 'Log in to generate summary' : summaryLoading ? 'Analyzing...' : 'Generate AI Summary'}
                    </button>
                  </div>

                  {summary ? (
                    <div className="p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/10 text-emerald-50/90 text-sm leading-relaxed animate-slide-up">
                      {summary}
                    </div>
                  ) : (
                    <div className="py-12 text-center border-2 border-dashed border-white/5 rounded-3xl">
                      <p className="text-white/20 text-sm italic">Generate AI highlights to see match summary.</p>
                    </div>
                  )}
                </div>

                <BallFeed
                  matchId={matchId}
                  lastSeq={lastSeq}
                  setLastSeq={setLastSeq}
                  onBallsChange={handleBallsChange}
                />
              </div>

              {/* Right Sidebar: Predictions, Leaderboard, Chat, Ask AI */}
              <aside className={`space-y-8 lg:sticky lg:top-28 h-fit ${mobileTab === 'match' ? 'hidden lg:block' : 'animate-fade-in'}`}>
                <div className={`${mobileTab === 'chat' ? 'hidden lg:block' : ''} space-y-8`}>
                  <PredictionBox matchId={matchId} user={user} />
                  <Leaderboard matchId={matchId} />
                </div>
                <div className={`${mobileTab === 'predict' ? 'hidden lg:block' : ''} space-y-8`}>
                  <ChatBox matchId={matchId} user={user} />
                  <AskTheMatch matchId={matchId} />
                </div>
              </aside>
            </div>
          </>
        )}
        {upcomingMatches.length > 0 && (
          <section className="glass-card mt-8" aria-labelledby="upcoming-fixtures-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
              <h2 id="upcoming-fixtures-title" className="card-title">Upcoming fixtures</h2>
              <p className="text-xs text-white/40">Next 7 days · times shown in your local timezone</p>
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {upcomingMatches.map((match) => (
                <li key={match.id} className="rounded-xl bg-black/20 border border-white/10 p-4">
                  <p className="text-sm font-semibold text-white">{match.name}</p>
                  <time
                    className="block mt-2 text-xs text-white/50"
                    dateTime={match.startingAt}
                  >
                    {formatFixtureStart(match.startingAt)}
                  </time>
                  <span className="inline-block mt-3 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    Upcoming
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-white/40">
              Live controls become available when a fixture starts.
            </p>
          </section>
        )}
      </main>

      <footer className="border-t border-white/5 py-12 bg-[#040d0b]/40 mt-12">
        <div className="max-w-[1440px] mx-auto px-6 text-center text-[10px] font-black text-white/20 uppercase tracking-[0.6em]">
          Krikbuzz Live Broadcast &copy; 2024 • AI Powered Cricket Insights
        </div>
      </footer>
    </div>
  )
}
