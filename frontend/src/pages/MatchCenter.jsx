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

const MATCH_ID = 'demo'

export default function MatchCenter() {
  const { user, logout } = useStore()
  const [lastSeq, setLastSeq] = useState(0)
  const [recentBalls, setRecentBalls] = useState([])
  const [wsConnected, setWsConnected] = useState(false)
  const [simulating, setSimulating] = useState(false)
  const [summary, setSummary] = useState('')
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [mobileTab, setMobileTab] = useState('match')
  const [notificationEnabled, setNotificationEnabled] = useState(false)

  // Request notification permission for wicket push alerts (bonus)
  useEffect(() => {
    if (!user || notificationEnabled) return
    if (!('Notification' in window)) return
    if (Notification.permission === 'granted') {
      setNotificationEnabled(true)
      return
    }
    if (Notification.permission === 'default') {
      Notification.requestPermission().then((perm) => {
        if (perm === 'granted') setNotificationEnabled(true)
      })
    }
  }, [user, notificationEnabled])

  const wsRef = useRef(null)
  const wsCreatedWithSeq = useRef(0)

  const handleBallsChange = useCallback((balls) => {
    setRecentBalls(balls)
  }, [])

  useEffect(() => {
    // The live WebSocket (and every match API) requires an authenticated session.
    if (!user) {
      setWsConnected(false)
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      return
    }

    if (wsRef.current && lastSeq <= wsCreatedWithSeq.current) return

    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }

    const ws = new MatchWebSocket(
      MATCH_ID,
      lastSeq,
      (ball) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-ball', { detail: ball }))
        if (ball.wicket) {
          window.dispatchEvent(new CustomEvent('krikbuzz-wicket', { detail: ball }))
        }
      },
      (chat) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-chat', { detail: chat }))
      },
      (data) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-prediction-scored', { detail: data }))
      },
      (err) => {
        console.error('WS error', err)
        // Session expired or invalid → clear it and return to login so the
        // reconnect loop (and the proxy socket errors) stops.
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

    return () => {
      ws.close()
      wsRef.current = null
    }
  }, [user, lastSeq])

  // Wicket push notification (bonus)
  useEffect(() => {
    if (!notificationEnabled) return
    const handleWicket = (e) => {
      const ball = e.detail
      if (!ball || !ball.wicket) return
      const title = `🚨 Wicket! ${ball.batsman} out`
      const body = `${ball.bowler} takes the wicket — ${ball.runs} run${ball.runs !== 1 ? 's' : ''} on the ball.`
      try {
        new Notification(title, {
          body,
          icon: '/icon-192.svg',
          badge: '/icon-192.svg',
          tag: `wicket-${ball.seq}`,
          renotify: true,
        })
      } catch {}
    }
    window.addEventListener('krikbuzz-wicket', handleWicket)
    return () => window.removeEventListener('krikbuzz-wicket', handleWicket)
  }, [notificationEnabled])

  const handleSimulate = async () => {
    setSimulating(true)
    try {
      await api.post(`/matches/${MATCH_ID}/simulate`)
      toast.success('Simulated next ball')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Simulation failed')
    } finally {
      setSimulating(false)
    }
  }

  const handleGenerateSummary = async () => {
    setSummaryLoading(true)
    try {
      const res = await api.post(`/matches/${MATCH_ID}/innings-summary`)
      setSummary(res.data?.summary || 'No summary available')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate summary')
    } finally {
      setSummaryLoading(false)
    }
  }


  return (
    <div className="min-h-screen flex flex-col bg-grid relative overflow-hidden">
      {/* Ambient background glow */}
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-10%] w-[30%] h-[30%] bg-teal-500/10 blur-[100px] rounded-full pointer-events-none" />

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-[#040d0b]/80 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto h-20 px-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-400 to-teal-600 rounded-2xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform duration-300">
                <span className="text-emerald-950 font-black text-xl">K</span>
              </div>
              <div className="hidden sm:block">
                <h1 className="font-bold text-lg text-white">Krikbuzz <span className="text-emerald-400">Live</span></h1>
                <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black">Match Centre</p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-4">
            <div className={`px-4 py-1.5 rounded-full border flex items-center gap-2 transition-all duration-300 ${
              wsConnected ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
            }`}>
              <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]'} ${wsConnected ? 'animate-pulse' : ''}`} />
              <span className="text-[10px] font-black uppercase tracking-widest">{wsConnected ? 'Live Connection' : 'Disconnected'}</span>
            </div>

            {user?.role === 'ADMIN' && (
              <button onClick={handleSimulate} disabled={simulating} className="btn-primary py-2 px-4 text-xs">
                {simulating ? 'Processing...' : 'Simulate'}
              </button>
            )}

            <div className="h-8 w-px bg-white/5 mx-2 hidden md:block" />

            <div className="hidden md:flex items-center gap-3">
              <div className="text-right">
                <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">{user?.name}</p>
                <button onClick={logout} className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest hover:text-emerald-300 transition-colors">Logout</button>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 font-bold">
                {user?.name?.charAt(0).toUpperCase()}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-3 sm:px-6 py-4 sm:py-6">
        {/* Mobile Tab Switcher */}
        <div className="lg:hidden flex p-1 rounded-2xl bg-white/5 border border-white/10 mb-6 backdrop-blur-md">
          {['match', 'predict', 'chat'].map((tab) => (
            <button
              key={tab}
              onClick={() => setMobileTab(tab)}
              className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all ${
                mobileTab === tab ? 'bg-emerald-500 text-emerald-950 shadow-lg' : 'text-white/40 hover:text-white'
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
            <Scoreboard matchId={MATCH_ID} recentBalls={recentBalls} />
            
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
              matchId={MATCH_ID}
              lastSeq={lastSeq}
              setLastSeq={setLastSeq}
              onBallsChange={handleBallsChange}
            />
          </div>

          {/* Right Sidebar: Predictions, Leaderboard, Chat, Ask AI */}
          <aside className={`space-y-8 lg:sticky lg:top-28 h-fit ${mobileTab === 'match' ? 'hidden lg:block' : 'animate-fade-in'}`}>
            <div className={`${mobileTab === 'chat' ? 'hidden lg:block' : ''} space-y-8`}>
              <PredictionBox matchId={MATCH_ID} user={user} />
              <Leaderboard matchId={MATCH_ID} />
            </div>
            <div className={`${mobileTab === 'predict' ? 'hidden lg:block' : ''} space-y-8`}>
              <ChatBox matchId={MATCH_ID} user={user} />
              <AskTheMatch matchId={MATCH_ID} />
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-white/5 py-12 bg-[#040d0b]/40 mt-12">
        <div className="max-w-[1440px] mx-auto px-6 text-center text-[10px] font-black text-white/20 uppercase tracking-[0.6em]">
          Krikbuzz Live Broadcast &copy; 2024 • AI Powered Cricket Insights
        </div>
      </footer>
    </div>
  )
}
