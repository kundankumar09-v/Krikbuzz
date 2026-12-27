import { useState, useEffect, useRef } from 'react'
import api from '../services/api'

const QUICK_QUESTIONS = [
  'Who scored the most runs?',
  'How many wickets fell?',
]

export default function AskTheMatch({ matchId }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [speaking, setSpeaking] = useState(false)
  const recognitionRef = useRef(null)

  const speechSupported =
    typeof window !== 'undefined' &&
    typeof (window.SpeechRecognition || window.webkitSpeechRecognition) === 'function'
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort()
      }
      if (ttsSupported) {
        window.speechSynthesis.cancel()
      }
    }
  }, [ttsSupported])

  const speakText = (text) => {
    if (!ttsSupported || !text) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.rate = 1.03
    utterance.pitch = 1
    utterance.onstart = () => setSpeaking(true)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    window.speechSynthesis.speak(utterance)
  }

  const stopSpeaking = () => {
    if (!ttsSupported) return
    window.speechSynthesis.cancel()
    setSpeaking(false)
  }

  const runAsk = async (q) => {
    const trimmed = q.trim()
    if (!trimmed) return

    setLoading(true)
    setError('')
    setAnswer('')
    stopSpeaking()

    try {
      const res = await api.post(`/matches/${matchId}/ask`, { question: trimmed })
      const reply = res.data.answer || 'No answer received'
      setAnswer(reply)
      if (voiceEnabled) {
        speakText(reply)
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to get answer')
    } finally {
      setLoading(false)
    }
  }

  const toggleListening = () => {
    if (!speechSupported) {
      setError('Voice input is not supported in this browser.')
      return
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    setError('')
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => setListening(true)
    recognition.onend = () => setListening(false)
    recognition.onerror = (event) => {
      setListening(false)
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(`Mic error: ${event.error}`)
      }
    }
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript.trim()) {
        setQuestion(transcript)
        runAsk(transcript)
      }
    }

    recognitionRef.current = recognition
    recognition.start()
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    runAsk(question)
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="card-title">Ask the Match</h2>
        <div className="flex items-center gap-1.5">
          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) stopSpeaking()
                setVoiceEnabled((v) => !v)
              }}
              title={voiceEnabled ? 'Mute voice replies' : 'Enable voice replies'}
              className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border transition-colors ${
                voiceEnabled
                  ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35'
                  : 'text-white/45 bg-white/5 border-white/10'
              }`}
            >
              {voiceEnabled ? '🔊 Voice On' : '🔇 Muted'}
            </button>
          )}
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80 bg-amber-500/10 border border-amber-400/20 px-2 py-0.5 rounded-full">
            AI Q&amp;A
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      {/* Quick Stats / Statistical Suggestions */}
      <div className="mt-3 pt-3 border-t border-white/10 mb-3">
        <div className="text-[11px] font-medium text-white/50 mb-2">Try asking:</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            'What is the required run rate?',
            'What is the projected score?',
            'Who scored the most runs?',
            'What is the current run rate?',
          ].map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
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
      </div>

      {!speechSupported && (
        <p role="status" className="mb-2 text-[11px] text-white/45">
          Voice input is not supported in this browser. Type your question instead.
        </p>
      )}
      {voiceEnabled && !ttsSupported && (
        <p role="status" className="mb-2 text-[11px] text-white/45">
          Voice replies are not supported here; answers will appear as text.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening...' : 'Ask anything about the match...'}
            disabled={loading}
            className="input-field py-2 flex-1 min-w-0"
          />
          {speechSupported && (
            <button
              type="button"
              onClick={toggleListening}
              disabled={loading}
              title={listening ? 'Stop listening' : 'Ask with voice'}
              aria-label={listening ? 'Stop listening' : 'Ask with voice'}
              className={`px-3 py-2 rounded-xl border text-sm font-semibold transition-all shrink-0 ${
                listening
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-white/5 border-white/15 text-emerald-200 hover:bg-emerald-500/15 hover:border-emerald-400/40'
              }`}
            >
              {listening ? '⏹' : '🎙️'}
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="cricket-btn w-full py-2"
        >
          {loading ? 'Thinking...' : 'Ask Match AI'}
        </button>
      </form>

      {answer && (
        <div className="mt-3 p-3 rounded-xl bg-black/25 border border-emerald-400/20">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Answer
            </span>
            {ttsSupported && (
              <button
                type="button"
                onClick={() => (speaking ? stopSpeaking() : speakText(answer))}
                className="text-[10px] font-semibold text-emerald-300/80 hover:text-emerald-200"
              >
                {speaking ? '⏹ Stop' : '🔊 Replay'}
              </button>
            )}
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
