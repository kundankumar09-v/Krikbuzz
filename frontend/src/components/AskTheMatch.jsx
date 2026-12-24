import { useState, useRef, useEffect } from 'react'
import api from '../services/api'
import { useStore } from '../store/useStore'

const QUICK_QUESTIONS = [
  'Who scored the most runs?',
  'How many wickets fell?',
]

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition

export default function AskTheMatch({ matchId }) {
  const { user } = useStore()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef(null)

  // Ask AI requires an authenticated session.
  if (!user) {
    return (
      <div className="glass-card animate-slide-up p-6 text-center">
        <h2 className="card-title">Ask the Match</h2>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80 bg-amber-500/10 border border-amber-400/20 px-2 py-0.5 rounded-full inline-block mb-3">
          AI Q&amp;A
        </span>
        <p className="text-white/60 text-sm">
          Please log in to ask questions about the match.
        </p>
      </div>
    )
  }

  useEffect(() => {
    if (!SpeechRecognition) return
    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = 'en-IN'

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript
      setQuestion(transcript)
    }

    recognition.onend = () => {
      setListening(false)
    }

    recognition.onerror = (err) => {
      console.error('Speech recognition error', err)
      setListening(false)
      if (err.error === 'not-allowed') {
        setError('Microphone access blocked. Type your question instead.')
      }
    }

    recognitionRef.current = recognition
    return () => {
      recognition.abort()
      recognitionRef.current = null
    }
  }, [])

  const toggleVoice = () => {
    if (!SpeechRecognition) {
      setError('Voice input not supported in this browser')
      return
    }
    if (listening) {
      recognitionRef.current.abort()
      setListening(false)
      return
    }
    setError('')
    setListening(true)
    recognitionRef.current.start()
  }

  const runAsk = async (q) => {
    const trimmed = q.trim()
    if (!trimmed) return

    setLoading(true)
    setError('')
    setAnswer('')

    try {
      const res = await api.post(`/matches/${matchId}/ask`, { question: trimmed })
      setAnswer(res.data.answer || 'No answer received')
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to get answer')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    runAsk(question)
  }

  return (
    <div className="glass-card animate-slide-up">
      <div className="flex items-center justify-between mb-3">
        <h2 className="card-title">Ask the Match</h2>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80 bg-amber-500/10 border border-amber-400/20 px-2 py-0.5 rounded-full">
          AI Q&amp;A
        </span>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-2.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading || listening}
            onClick={() => {
              setQuestion(q)
              runAsk(q)
            }}
            className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/35 text-emerald-100/80 transition-colors disabled:opacity-45"
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="relative">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask anything about the match..."
            disabled={loading || listening}
            className="input-field py-2 pr-12"
          />
          <button
            type="button"
            onClick={toggleVoice}
            disabled={loading}
            aria-label={listening ? 'Stop listening' : 'Start voice input'}
            className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full transition-colors ${
              listening
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse'
                : 'bg-white/5 text-emerald-400 border border-emerald-400/30 hover:bg-emerald-500/20'
            }`}
          >
            {listening ? '⏹' : '🎙️'}
          </button>
        </div>
        <button
          type="submit"
          disabled={loading || !question.trim() || listening}
          className="cricket-btn w-full py-2"
        >
          {loading ? 'Thinking...' : 'Ask Match AI'}
        </button>
      </form>

      {answer && (
        <div className="mt-3 p-3 rounded-xl bg-black/25 border border-emerald-400/20">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
            Answer
          </div>
          <div className="text-xs sm:text-[13px] leading-relaxed text-emerald-50/90 whitespace-pre-wrap">
            {answer}
          </div>
        </div>
      )}

      <p className="text-[10px] text-white/35 mt-2.5">
        Grounded strictly in stored ball-by-ball match data.
      </p>
    </div>
  )
}
