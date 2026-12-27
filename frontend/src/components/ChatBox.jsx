import { useState, useEffect, useRef } from 'react'
import api from '../services/api'

export default function ChatBox({ matchId, user }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const chatRef = useRef(null)

  useEffect(() => {
    let active = true
    setMessages([])
    setError('')
    const fetchMessages = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/chat`)
        if (!active) return
        setMessages(res.data?.messages || [])
      } catch (err) {
        if (!active) return
        console.error('Chat fetch failed', err)
        setError('Could not refresh chat history for this match.')
      }
    }
    fetchMessages()
    return () => {
      active = false
    }
  }, [matchId])

  useEffect(() => {
    const handleChat = (e) => {
      const msg = e.detail
      if (!msg || msg.matchId !== matchId) return
      setMessages((prev) => {
        if (msg.id && prev.some((m) => m.id === msg.id)) return prev
        return [...prev, msg]
      })
    }

    window.addEventListener('krikbuzz-chat', handleChat)
    return () => window.removeEventListener('krikbuzz-chat', handleChat)
  }, [matchId])

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight
    }
  }, [messages.length])

  const sendMessage = async (e) => {
    e.preventDefault()
    if (!input.trim()) return
    if (!user?.id) {
      setError('Please log in to chat')
      return
    }

    setLoading(true)
    setError('')
    try {
      await api.post(`/matches/${matchId}/chat`, { text: input.trim() })
      setInput('')
    } catch (err) {
      if (err.response?.status === 422) {
        setError(err.response.data?.error || 'Message blocked by AI moderation')
      } else if (err.response?.status === 429) {
        setError(err.response.data?.error || 'Rate limit exceeded (max 5 / 10s)')
      } else {
        setError(err.response?.data?.error || 'Failed to send message')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      data-testid="chat-box"
      className="glass-card animate-slide-up bg-gradient-to-br from-[#0c231c]/90 via-[#061511]/95 to-[#040d0b] border border-emerald-500/30 shadow-[0_8px_32px_rgba(16,185,129,0.15)] p-5 rounded-2xl flex flex-col h-[420px]"
    >
      <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20 mb-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]">
            💬
          </div>
          <div>
            <h2 className="card-title text-base bg-gradient-to-r from-emerald-200 to-white bg-clip-text text-transparent">Live Fan Arena</h2>
            <p className="text-[10px] text-emerald-400/70 font-medium">Chat live with cricket fans worldwide</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 rounded-full shadow-[0_0_10px_rgba(16,185,129,0.2)]">
            AI Moderated
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs mb-3 shrink-0 flex items-center gap-2">
          <span>⚠️</span> {error}
        </div>
      )}

      <div
        ref={chatRef}
        className="flex-1 overflow-y-auto space-y-3 mb-3 pr-2 scrollbar-thin scrollbar-thumb-emerald-500/20 scrollbar-track-transparent"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-emerald-300/60 text-xs bg-emerald-950/20 rounded-xl border border-dashed border-emerald-500/25 p-6">
            <div className="text-2xl mb-2">🏟️</div>
            <p className="font-semibold text-emerald-200">The Arena is quiet!</p>
            <p className="text-[11px] text-emerald-400/70 mt-1">Be the first passionate fan to kick off the match banter.</p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isMine = user?.id && msg.userId === user.id
            const initial = (msg.userName || 'F').charAt(0).toUpperCase()
            return (
              <div key={msg.id || index} className={`flex items-start gap-2.5 animate-fade-in ${isMine ? 'flex-row-reverse' : ''}`}>
                <div className={`w-7 h-7 rounded-xl ${isMine ? 'bg-teal-500/25 border-teal-400/40 text-teal-200' : 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'} text-[11px] font-black flex items-center justify-center shrink-0 shadow-sm mt-0.5`}>
                  {initial}
                </div>
                <div className={`min-w-0 max-w-[80%] rounded-2xl px-3.5 py-2 text-xs shadow-sm ${
                  isMine 
                    ? 'bg-gradient-to-r from-emerald-600/30 to-teal-600/30 border border-emerald-400/40 text-emerald-50 rounded-tr-sm' 
                    : 'bg-black/40 border border-emerald-500/20 text-emerald-100 rounded-tl-sm'
                }`}>
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span className={`font-bold text-[11px] ${isMine ? 'text-teal-300' : 'text-emerald-300'}`}>
                      {isMine ? 'You' : msg.userName}
                    </span>
                    <span className="text-[9px] text-emerald-400/50">
                      {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                  <div className="text-white/90 break-words leading-relaxed text-[13px] font-medium">{msg.text}</div>
                </div>
              </div>
            )
          })
        )}
      </div>

      <form onSubmit={sendMessage} className="flex gap-2 pt-2 border-t border-emerald-500/20 shrink-0">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={user?.id ? "Cheer, banter, or react to the match..." : "Log in to join the fan arena..."}
          aria-label="Chat message input"
          disabled={!user?.id || loading}
          className="input-field flex-1 min-w-0 py-2.5 px-4 text-xs bg-black/45 border-emerald-500/30 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 rounded-xl"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={loading || !input.trim() || !user?.id}
          className="cricket-btn px-5 py-2.5 shrink-0 text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_4px_16px_rgba(16,185,129,0.25)] transition-all rounded-xl disabled:opacity-50"
        >
          {loading ? 'Sending...' : 'Send 🚀'}
        </button>
      </form>
    </div>
  )
}
