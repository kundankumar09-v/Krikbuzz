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
    const fetchMessages = async () => {
      try {
        const res = await api.get(`/matches/${matchId}/chat`)
        if (!active) return
        setMessages(res.data?.messages || [])
      } catch (err) {
        console.error('Chat fetch failed', err)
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
      if (!msg) return
      setMessages((prev) => {
        if (msg.id && prev.some((m) => m.id === msg.id)) return prev
        return [...prev, msg]
      })
    }

    window.addEventListener('krikbuzz-chat', handleChat)
    return () => window.removeEventListener('krikbuzz-chat', handleChat)
  }, [])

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
    <div className="glass-card animate-slide-up">
      <div className="flex items-center justify-between mb-3">
        <h2 className="card-title">Fan Chat</h2>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/75 bg-emerald-500/10 border border-emerald-400/20 px-2 py-0.5 rounded-full">
          AI Moderated
        </span>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      <div
        ref={chatRef}
        className="max-h-[240px] min-h-[120px] overflow-y-auto space-y-2 mb-3 pr-1"
      >
        {messages.length === 0 ? (
          <div className="h-[110px] flex items-center justify-center text-center text-white/40 text-xs bg-black/15 rounded-xl border border-dashed border-white/10 px-4">
            No messages yet. Say hello to other fans!
          </div>
        ) : (
          messages.map((msg, index) => {
            const isMine = user?.id && msg.userId === user.id
            const initial = (msg.userName || 'F').charAt(0).toUpperCase()
            return (
              <div key={msg.id || index} className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {initial}
                </div>
                <div className={`min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs ${
                  isMine ? 'bg-emerald-500/15 border border-emerald-400/25' : 'bg-black/25 border border-white/10'
                }`}>
                  <div className="font-semibold text-emerald-300 text-[11px]">{msg.userName}</div>
                  <div className="text-white/85 break-words mt-0.5">{msg.text}</div>
                </div>
              </div>
            )
          })
        )}
      </div>

      <form onSubmit={sendMessage} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Say something..."
          disabled={!user?.id || loading}
          className="input-field flex-1 min-w-0 py-2"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || !user?.id}
          className="cricket-btn px-4 py-2 shrink-0"
        >
          Send
        </button>
      </form>

      <p className="text-[10px] text-white/35 mt-2">
        Limit: 5 messages per 10 seconds
      </p>
    </div>
  )
}
