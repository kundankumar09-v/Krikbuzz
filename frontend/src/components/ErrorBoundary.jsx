import { Component } from 'react'
import { cricketBtnOutline } from './ui'

export class ErrorBoundary extends Component {
  state = { hasError: false, error: null }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Krikbuzz ErrorBoundary caught:', error, errorInfo)
  }

  render() {
    const title = 'Something went wrong'

    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-cricket-dark p-4">
          <div className="max-w-md card p-8 sm:p-10 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-500/20 flex items-center justify-center mx-auto mb-4">
              <span className="text-rose-400 text-xl">⚠</span>
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{title}</h2>
            <p className="text-white/60 text-sm mb-6">
              {this.state.error?.message || 'An unexpected error occurred.'}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null })
                window.location.reload()
              }}
              className="cricket-btn-outline"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
