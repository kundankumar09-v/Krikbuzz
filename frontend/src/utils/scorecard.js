export const formatOvers = (overs) => {
  if (overs == null) return '0.0'
  const whole = Math.floor(overs)
  const decimal = Math.round((overs - whole) * 10)
  return `${whole}.${decimal}`
}

export const formatRunRate = (rr) => {
  if (rr == null) return '0.00'
  return rr.toFixed(2)
}

export const bucketLabel = (bucket) => {
  const labels = {
    '0-5': '0-5 runs',
    '6-10': '6-10 runs',
    '11+': '11+ runs',
  }
  return labels[bucket] || bucket
}