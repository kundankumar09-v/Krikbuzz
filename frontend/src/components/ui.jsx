import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const cricketBtn = 'cricket-btn'
export const cricketBtnOutline = 'cricket-btn-outline'
export const cricketBtnRed =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-semibold text-sm transition-all duration-200 bg-rose-600 hover:bg-rose-500 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-rose-400 disabled:opacity-45 disabled:cursor-not-allowed text-white'

// Skeleton loading shimmer
export const skeleton = 'animate-pulse bg-gradient-to-r from-white/10 via-white/20 to-white/10 bg-[length:200%_100%]'

// Simple retryable fetch wrapper used by non-axios code paths
export async function fetchWithRetry(input, init = {}, retries = 2, delayMs = 800) {
  let lastErr
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(input, init)
      if (!res.ok && res.status >= 500 && i < retries) {
        throw new Error(`server ${res.status}`)
      }
      return res
    } catch (err) {
      lastErr = err
      if (i < retries) await new Promise((r) => setTimeout(r, delayMs))
    }
  }
  throw lastErr
}
