import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function HomePage() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login, signup, isAuthenticated } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/match')
    }
  }, [isAuthenticated, navigate])

  if (isAuthenticated) {
    return null
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'login') {
        await login(email, password, name)
      } else {
        await signup(email, password, name)
      }
      navigate('/match')
    } catch (err) {
      setError(err.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-grid relative overflow-hidden">
      {/* Ambient background glow */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/20 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-teal-500/10 blur-[120px] rounded-full pointer-events-none" />

      {/* Navigation */}
      <nav className="sticky top-0 z-50 border-b border-white/5 bg-[#040d0b]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-20 px-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 bg-gradient-to-br from-emerald-400 to-teal-600 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-950/40 group-hover:scale-110 transition-transform duration-300">
              <span className="text-emerald-950 font-black text-xl">K</span>
            </div>
            <span className="font-bold text-2xl tracking-tight text-white">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </span>
          </Link>
          <div className="flex items-center gap-6">
            <Link to="/match" className="hidden sm:block text-sm font-medium text-white/60 hover:text-emerald-400 transition-colors">
              Live Scores
            </Link>
            <button
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="btn-primary py-2 px-6"
            >
              {mode === 'login' ? 'Get Started' : 'Sign In'}
            </button>
          </div>
        </div>
      </nav>

      <main className="flex-1 flex flex-col lg:flex-row items-center justify-center max-w-7xl mx-auto w-full px-6 py-12 gap-16">
        {/* Hero Content */}
        <div className="flex-1 text-center lg:text-left space-y-8 animate-fade-in">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-semibold animate-float">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            Live World Cup 2024
          </div>
          <h1 className="text-6xl sm:text-7xl font-black text-white leading-[1.1] tracking-tight">
            Cricket Experience <br />
            <span className="text-gradient">Redefined.</span>
          </h1>
          <p className="text-white/50 text-xl leading-relaxed max-w-xl mx-auto lg:mx-0">
            Real-time ball tracking, AI-powered insights, and a global fan community. 
            Feel every wicket, every boundary, in stunning detail.
          </p>
          
          <div className="grid grid-cols-3 gap-8 pt-8">
            {[
              { label: 'Real-time', value: '100ms' },
              { label: 'Active Fans', value: '50k+' },
              { label: 'AI Accuracy', value: '99%' },
            ].map((stat) => (
              <div key={stat.label}>
                <div className="text-2xl font-bold text-white">{stat.value}</div>
                <div className="text-sm text-white/40">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Auth Card */}
        <div className="w-full max-w-md animate-slide-up">
          <div className="glass-card">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-white mb-3">
                {mode === 'login' ? 'Welcome Back' : 'Create Account'}
              </h2>
              <p className="text-white/40">
                {mode === 'login'
                  ? 'Sign in to continue your cricket journey.'
                  : 'Join the most advanced cricket community.'}
              </p>
            </div>

            {error && (
              <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-3">
                <div className="w-1 h-4 bg-rose-500 rounded-full" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {mode === 'signup' && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/40 uppercase tracking-widest px-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    data-testid="signup-name"
                    aria-label="Full name"
                    className="input-field"
                    placeholder="Enter your name"
                    disabled={loading}
                  />
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-widest px-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  data-testid="auth-email"
                  aria-label="Email address"
                  className="input-field"
                  placeholder="name@example.com"
                  disabled={loading}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-widest px-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="auth-password"
                  aria-label="Password"
                  className="input-field"
                  placeholder="••••••••"
                  disabled={loading}
                />
              </div>

              <button
                type="submit"
                data-testid="auth-submit"
                aria-label={mode === 'login' ? 'Sign in' : 'Create account'}
                disabled={loading}
                className="btn-primary w-full py-4 text-base mt-4"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-emerald-950/30 border-t-emerald-950 rounded-full animate-spin" />
                    Processing...
                  </span>
                ) : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <div className="mt-8 pt-8 border-t border-white/5 text-center">
              <p className="text-white/40 text-sm">
                {mode === 'login' ? "Don't have an account?" : "Already have an account?"}
                <button
                  data-testid="mode-toggle"
                  aria-label={mode === 'login' ? 'Switch to sign up' : 'Switch to sign in'}
                  onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
                  className="ml-2 text-emerald-400 font-bold hover:text-emerald-300 transition-colors"
                >
                  {mode === 'login' ? 'Register Now' : 'Sign In'}
                </button>
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-white/5 py-12 bg-[#040d0b]/40">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8 text-sm text-white/30">
          <div className="flex items-center gap-8">
            <span className="hover:text-white transition-colors cursor-pointer">Match Rules</span>
            <span className="hover:text-white transition-colors cursor-pointer">Leaderboard</span>
            <span className="hover:text-white transition-colors cursor-pointer">Predictions</span>
          </div>
          <span>&copy; 2024 Krikbuzz Live. Built for ultimate fans.</span>
        </div>
      </footer>
    </div>
  )
}
