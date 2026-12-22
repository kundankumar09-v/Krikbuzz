import { useState, useEffect, useRef } from 'react'
import api from '../services/api'

export default function ChatBox({ matchId, user }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const chatRef = useRef(null)

  useEffect(() => {
    const fetchMessages = async () => {
      try {
        // Poll for messages since there's no dedicated GET endpoint yet
        // We'll rely on WebSocket for real-time
      } catch (err) {
        console.error('Chat fetch failed', err)
      }
    }
    fetchMessages()
  }, [matchId])

  useEffect(() => {
    const handleChat = (e) => {
      const msg = e.detail
      setMessages((prev) => [...prev, msg])
      if (chatRef.current) {
        chatRef.current.scrollTop = chatRef.current.scrollHeight
      }
    }

    window.addEventListener('krikbuzz-chat', handleChat)
    return () => window.removeEventListener('krikbuzz-chat', handleChat)
  }, [])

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
      const res = await api.post(`/matches/${matchId}/chat`, { text: input })
      if (res.status === 422 || res.status === 429) {
        setError('Message blocked by moderation or rate limit')
        return
      }
      setInput('')
    } catch (err) {
      if (err.response && err.response.status === 422) {
        setError('Message blocked by AI moderation (abuse detected)')
      } else if (err.response && err.response.status === 429) {
        setError('Rate limit exceeded. Max 5 messages per 10 seconds.')
      } else {
        setError('Failed to send message')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card">
      <h2 className="font-semibold text-cricket-light mb-3">Fan Chat</h2>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm mb-3">
          {error}
        </div>
      )}

      <div ref={chatRef} className="max-h-[200px] overflow-y-auto space-y-2 mb-3">
        {messages.length === 0 ? (
          <div className="text-center py-4 text-cricket-light/50 text-sm">
            No messages yet. Start the conversation!
          </div>
        ) : (
          messages.map((msg, index) => (
            <div key={index} className="flex gap-2">
              <span className="text-xs font-bold text-cricket-green">{msg.userName}</span>
              <span className="text-xs text-white/70">{msg.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={sendMessage} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message..."
          disabled={!user?.id || loading}
          className="flex-1 px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white focus:outline-none focus:ring-2 focus:ring-cricket-green text-sm"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || !user?.id}
          className="cricket-btn py-2 px-4 text-sm"
        >
          Send
        </button>
      </form>

      <p className="text-[10px] text-cricket-light/50 mt-1">
        Max 5 messages per 10 seconds. AI moderation active.
      </p>
    </div>
  )
}