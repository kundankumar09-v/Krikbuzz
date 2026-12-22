import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const cricketBtn = 'px-4 py-2 rounded-lg font-medium transition-all duration-200 bg-cricket-green hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-cricket-gold focus:ring-offset-2 focus:ring-offset-cricket-dark disabled:opacity-50 disabled:cursor-not-allowed text-white'

export const cricketBtnOutline = 'px-4 py-2 rounded-lg font-medium transition-all duration-200 border-2 border-cricket-green hover:bg-cricket-green/20 focus:outline-none focus:ring-2 focus:ring-cricket-green text-white'

export const cricketBtnRed = 'px-4 py-2 rounded-lg font-medium transition-all duration-200 bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-cricket-dark disabled:opacity-50 disabled:cursor-not-allowed text-white'