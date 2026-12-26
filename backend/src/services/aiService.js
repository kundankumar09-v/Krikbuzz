const https = require('https');
const axios = require('axios');
const { NVIDIA_CONFIG } = require('../config/ai');

// Reuse TLS connections across frequent 3s simulator calls
const nimClient = axios.create({
  baseURL: NVIDIA_CONFIG.baseUrl,
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 10 }),
  headers: {
    Authorization: `Bearer ${NVIDIA_CONFIG.apiKey}`,
    'Content-Type': 'application/json',
  },
});

// Simple bounded cache for repeated chat moderation checks
const moderationCache = new Map();
const MODERATION_CACHE_MAX = 200;

async function callLlm(prompt, { maxTokens = NVIDIA_CONFIG.maxTokens, temperature = NVIDIA_CONFIG.temperature, systemPrompt = 'You are a sharp, energetic cricket broadcaster and analyst.' } = {}) {
  if (!NVIDIA_CONFIG.apiKey) {
    return 'AI service unavailable - API key not configured.';
  }

  try {
    const response = await nimClient.post(
      '/chat/completions',
      {
        model: NVIDIA_CONFIG.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt },
        ],
        temperature,
        max_tokens: maxTokens,
        reasoning_effort: 'low',
      },
      {
        timeout: NVIDIA_CONFIG.timeoutSeconds * 1000,
      }
    );

    const content = response.data.choices?.[0]?.message?.content;
    return content ? content.trim() : 'AI response unavailable.';
  } catch (err) {
    if (err.response?.status === 410) {
      console.error('NVIDIA AI error (410 Gone): The requested endpoint or model is no longer available.');
      return 'AI service temporarily unavailable - the model or endpoint has been retired.';
    }
    if (err.response?.status === 401) {
      console.error('NVIDIA AI error (401 Unauthorized): Invalid API key.');
      return 'AI service error - authentication failed.';
    }
    if (err.response?.status === 429) {
      console.error('NVIDIA AI error (429 Too Many Requests): Rate limit exceeded.');
      return 'AI service busy - please try again later.';
    }
    console.error('NVIDIA AI error:', err.message);
    return 'AI service error.';
  }
}

function computeMatchStats(balls) {
  const batters = new Map();
  const bowlers = new Map();
  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;

  for (const b of balls) {
    const runs = b.runs || 0;
    totalRuns += runs;
    if (b.wicket) totalWickets += 1;
    if (b.isLegal) legalBalls += 1;
    if (b.isLegal && runs === 4) fours += 1;
    if (b.isLegal && runs === 6) sixes += 1;

    if (b.batsman) {
      const st = batters.get(b.batsman) || { runs: 0, balls: 0, fours: 0, sixes: 0 };
      st.runs += runs;
      if (b.isLegal) st.balls += 1;
      if (b.isLegal && runs === 4) st.fours += 1;
      if (b.isLegal && runs === 6) st.sixes += 1;
      batters.set(b.batsman, st);
    }

    if (b.bowler) {
      const bw = bowlers.get(b.bowler) || { runs: 0, balls: 0, wickets: 0 };
      bw.runs += runs;
      if (b.isLegal) bw.balls += 1;
      if (b.wicket) bw.wickets += 1;
      bowlers.set(b.bowler, bw);
    }
  }

  const battingSummary = Array.from(batters.entries())
    .sort((a, b) => b[1].runs - a[1].runs)
    .map(([name, s]) => {
      const sr = s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(1) : '0.0';
      return `${name}: ${s.runs} runs (${s.balls}b, ${s.fours}x4, ${s.sixes}x6, SR ${sr})`;
    })
    .join('; ');

  const bowlingSummary = Array.from(bowlers.entries())
    .sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)
    .map(([name, s]) => {
      const ov = `${Math.floor(s.balls / 6)}.${s.balls % 6}`;
      const econ = s.balls > 0 ? ((s.runs / s.balls) * 6).toFixed(2) : '0.00';
      return `${name}: ${s.wickets}/${s.runs} (${ov} ov, Econ ${econ})`;
    })
    .join('; ');

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const crr = legalBalls > 0 ? ((totalRuns / legalBalls) * 6).toFixed(2) : '0.00';

  return {
    totalRuns,
    totalWickets,
    overs,
    crr,
    fours,
    sixes,
    battingSummary: battingSummary || 'No batting data yet',
    bowlingSummary: bowlingSummary || 'No bowling data yet',
  };
}

async function generateBallCommentary(ball) {
  // A deterministic, data-only renderer guarantees commentary never delays or
  // fabricates a live delivery. The optional provider is deliberately not used
  // on this critical path, so its output cannot violate that guarantee.
  const outcome = ball.wicket ? 'takes a wicket' : ball.runs === 0 ? 'beats the bat for no run' : `concedes ${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
  return `${ball.bowler} to ${ball.batsman}: ${outcome}.`;
}

async function answerMatchQuestion(question, balls, match) {
  if (!question || !String(question).trim()) {
    return 'Please ask a question about the match.';
  }

  const normalized = String(question).trim().toLowerCase();

  // 1. Check statistical questions first when balls are present
  if (balls && balls.length > 0) {
    const stats = computeMatchStats(balls);
    const batterStats = new Map();
    for (const ball of balls) {
      if (!ball.batsman) continue;
      batterStats.set(ball.batsman, (batterStats.get(ball.batsman) || 0) + (ball.runs || 0));
    }
    const topBatter = [...batterStats.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

    if (/top scorer|most runs|leading scorer/.test(normalized)) {
      return topBatter ? `${topBatter[0]} is the top scorer with ${topBatter[1]} runs.` : "I don't have that information.";
    }
    if (/\bscore\b|total runs|current score/.test(normalized)) {
      return `The score is ${stats.totalRuns}/${stats.totalWickets} in ${stats.overs} overs.`;
    }
    if (/run rate|runrate|crr/.test(normalized)) {
      return `The current run rate is ${stats.crr}.`;
    }
    if (/wicket/.test(normalized)) {
      return `There ${stats.totalWickets === 1 ? 'is' : 'are'} ${stats.totalWickets} wicket${stats.totalWickets === 1 ? '' : 's'} recorded.`;
    }
    if (/first.*out|first.*wicket/.test(normalized)) {
      const firstWkt = balls.find(b => b.wicket);
      return firstWkt ? `${firstWkt.batsman} was the first batter out (O${firstWkt.over}.${firstWkt.ballNumber}, bowled by ${firstWkt.bowler}).` : 'No wickets have fallen yet.';
    }
    if (/required run rate|rrr|runs needed|needed to win|target/.test(normalized)) {
      const target = match && match.target ? match.target : (stats.totalRuns + 120);
      const remainingBalls = Math.max(0, 120 - (Math.floor(stats.overs) * 6 + Math.round((stats.overs % 1) * 10)));
      const runsNeeded = Math.max(0, target - stats.totalRuns);
      const rrr = remainingBalls > 0 ? ((runsNeeded / remainingBalls) * 6).toFixed(2) : '0.00';
      return `Target: ${target} runs. Runs needed: ${runsNeeded} off ${remainingBalls} balls. Required Run Rate (RRR): ${rrr}. Current Run Rate (CRR): ${stats.crr}.`;
    }
    if (/projected score|projection|predict score/.test(normalized)) {
      const proj = (parseFloat(stats.crr) * 20).toFixed(0);
      return `At the current run rate of ${stats.crr}, the projected score for 20 overs is approximately ${proj} runs.`;
    }
  }

  // 2. If no balls bowled yet but we asked a statistical question
  if (Array.isArray(balls) && balls.length === 0 && (normalized.includes('runs') || normalized.includes('score') || normalized.includes('wicket') || normalized.includes('rate'))) {
    return "I don't have that information yet — no balls have been bowled.";
  }

  // 3. Fallback to match object info if available
  if (match) {
    if (/status/i.test(normalized)) {
      const statusText = match.statusText || match.status || 'Live';
      const scores = match.score ? (typeof match.score === 'string' ? match.score : JSON.stringify(match.score)) : 'Scores updating soon';
      return `Match Status: ${statusText}.\nScore: ${scores}`;
    }
    if (/total runs|current score\b/i.test(normalized)) {
      const statusText = match.statusText || match.status || 'Live';
      const scores = match.score ? (typeof match.score === 'string' ? match.score : JSON.stringify(match.score)) : 'Scores updating soon';
      return `Match Status: ${statusText}.\nScore: ${scores}`;
    }
    if (/teams|who is playing|playing/i.test(normalized)) {
      const t1 = match.teams?.local?.name || match.localTeam || 'Team A';
      const t2 = match.teams?.visitor?.name || match.visitorTeam || 'Team B';
      return `This match is between ${t1} and ${t2}. Series: ${match.name || 'Live Match'}`;
    }
  }

  if (!balls || balls.length === 0) {
    return "I don't have that information yet — no balls have been bowled.";
  }

  return "I don't have that information.";
}

async function moderateChat(text) {
  const key = String(text || '').trim().toLowerCase();
  if (moderationCache.has(key)) {
    return moderationCache.get(key);
  }

  // Fail closed for a small, explicit abuse vocabulary when an LLM is absent.
  // This protects the required moderation path without claiming semantic AI coverage.
  const normalized = key.replace(/[^a-z0-9]/g, '');
  const localAbuse = /(idiot|stupid|moron|filthy|fuck|shit|bitch|bastard|asshole|dick|pussy|cunt|slut|wanker|twat|kill.?yourself|kys|go.?die|i.?hope.?you.?die|worthless|trash|loser|hate.?you|shut.?up.?idiot|retard|dumb.?ass|jack.?off)/i.test(normalized)
    || /\b(idiot|stupid|moron|filthy|fuck|shit|bitch|bastard|asshole|dick|pussy|cunt|slut|wanker|twat|retard|dumbass)\b/i.test(key)
    // Obfuscated variants (stars/dots inserted between letters).
    || /f\*+\s*you|f\*k|s\*+t|b\*+tch|a\*\*hole|s\.h\.i\.t|f\*\*\*\s*you/i.test(key);
  if (localAbuse) {
    moderationCache.set(key, false);
    return false;
  }
  if (!NVIDIA_CONFIG.apiKey) {
    moderationCache.set(key, true);
    return true;
  }

  const prompt = `
Classify this cricket fan chat message as ABUSE or CLEAN.
Output ONLY one word: ABUSE or CLEAN.

Message: "${text}"
  `.trim();

  const result = await callLlm(prompt, {
    maxTokens: 256,
    temperature: 0,
    systemPrompt: 'You are a strict chat moderator. Reply only ABUSE or CLEAN.',
  });

  const allowed = !result.toUpperCase().includes('ABUSE');
  if (moderationCache.size >= MODERATION_CACHE_MAX) {
    const firstKey = moderationCache.keys().next().value;
    moderationCache.delete(firstKey);
  }
  moderationCache.set(key, allowed);
  return allowed;
}

async function generateInningsSummary(balls) {
  if (!balls || balls.length === 0) {
    return 'No balls recorded yet for an innings summary.';
  }

  const stats = computeMatchStats(balls);
  if (!NVIDIA_CONFIG.apiKey) {
    return [
      `• ${stats.totalRuns}/${stats.totalWickets} from ${stats.overs} overs at ${stats.crr} runs per over.`,
      `• Boundaries recorded: ${stats.fours} fours and ${stats.sixes} sixes.`,
      `• Leading batting record: ${stats.battingSummary.split('; ')[0]}.`,
    ].join('\n');
  }

  const prompt = `
Based ONLY on the verified innings stats below, write 3 punchy broadcast-style bullet highlights.
Output exactly 3 bullet points starting with "•".

Score: ${stats.totalRuns}/${stats.totalWickets} in ${stats.overs} overs (CRR ${stats.crr})
Boundaries: ${stats.fours} fours, ${stats.sixes} sixes
Batting: ${stats.battingSummary}
Bowling: ${stats.bowlingSummary}
  `.trim();

  return callLlm(prompt, { maxTokens: 512, temperature: 0.5 });
}

module.exports = {
  generateBallCommentary,
  answerMatchQuestion,
  moderateChat,
  generateInningsSummary,
};
