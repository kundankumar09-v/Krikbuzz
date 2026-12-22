import { useState } from 'react'
import api from '../services/api'
import { cricketBtn } from '../components/ui'

export default function AskTheMatch({ matchId }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const askQuestion = async (e) => {
    e.preventDefault()
    if (!question.trim()) return

    setLoading(true)
    setError('')
    setAnswer('')

    try {
      const res = await api.post(`/matches/${matchId}/ask`, { question })
      setAnswer(res.data.answer || 'No answer received')
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to get answer')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card">
      <h2 className="font-semibold text-cricket-light mb-3">Ask the Match</h2>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm mb-3">
          {error}
        </div>
      )}

      <form onSubmit={askQuestion} className="space-y-3">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Who is the top scorer?"
          disabled={loading}
          className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white focus:outline-none focus:ring-2 focus:ring-cricket-green text-sm"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className={cricketBtn + ' w-full text-sm'}
        >
          {loading ? 'Asking...' : 'Ask'}
        </button>
      </form>

      {answer && (
        <div className="mt-3 pt-3 border-t border-white/10">
          <div className="text-xs font-bold text-cricket-light mb-1">Answer:</div>
          <div className="text-sm text-cricket-light/90 whitespace-pre-wrap">{answer}</div>
        </div>
      )}

      <p className="text-[10px] text-cricket-light/50 mt-3">
        Answers are based only on match data. No invented stats.
      </p>
    </div>
  )
}