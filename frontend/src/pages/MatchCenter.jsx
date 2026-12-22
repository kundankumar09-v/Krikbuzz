import { useState, useEffect, useRef } from 'react'
import { useMatchWebSocket } from '../hooks/useMatchWebSocket'
import Scoreboard from '../components/Scoreboard'
import BallFeed from '../components/BallFeed'
import PredictionBox from '../components/PredictionBox'
import Leaderboard from '../components/Leaderboard'
import ChatBox from '../components/ChatBox'
import AskTheMatch from '../components/AskTheMatch'
import { useStore } from '../store/useStore'
import { cricketBtn } from '../components/ui'

const MATCH_ID = 'demo'

export default function MatchCenter() {
  const { user, logout } = useStore()
  const [lastSeq, setLastSeq] = useState(0)

  const wsRef = useRef(null)

  useEffect(() => {
    wsRef.current = new (require('../services/ws').MatchWebSocket)(
      MATCH_ID,
      lastSeq,
      (ball) => {
        // Ball received via WebSocket - handled by BallFeed component
        window.dispatchEvent(new CustomEvent('krikbuzz-ball', { detail: ball }))
      },
      (chat) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-chat', { detail: chat }))
      },
      (data) => {
        window.dispatchEvent(new CustomEvent('krikbuzz-prediction-scored', { detail: data }))
      },
      (err) => console.error('WS error', err),
      () => console.log('WS connected')
    )

    return () => {
      if (wsRef.current) wsRef.current.close()
    }
  }, [lastSeq])

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <header className="h-16 bg-cricket-dark/80 border-b border-white/10 flex items-center justify-between px-4 sticky top-0 z-20 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-cricket-green rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-xs">K</span>
          </div>
          <h1 className="font-bold text-lg tracking-tight">Krikbuzz Live</h1>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-xs bg-cricket-green/20 text-cricket-green px-2 py-1 rounded-full border border-cricket-green/30">
            ● Live
          </span>
          <button
            onClick={logout}
            className="cricket-btn-outline text-xs px-3 py-1.5"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden flex flex-col md:flex-row">
        {/* Left: Scoreboard + Ball Feed */}
        <div className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 space-y-4">
          <Scoreboard matchId={MATCH_ID} />
          <BallFeed matchId={MATCH_ID} lastSeq={lastSeq} setLastSeq={setLastSeq} />
        </div>

        {/* Right: Predictions, Leaderboard, Chat, Ask */}
        <div className="w-full md:w-80 border-l border-white/10 p-3 sm:p-4 overflow-y-auto space-y-4 flex-shrink-0">
          <div className="space-y-3">
            <PredictionBox matchId={MATCH_ID} user={user} />
            <Leaderboard matchId={MATCH_ID} />
          </div>
          <div className="space-y-3">
            <ChatBox matchId={MATCH_ID} user={user} />
            <AskTheMatch matchId={MATCH_ID} />
          </div>
        </div>
      </div>

      <footer className="h-10 border-t border-white/10 bg-cricket-dark/50 flex items-center justify-center px-4 text-xs text-white/40">
        Krikbuzz Live • Demo match running 24/7
      </footer>
    </div>
  )
}