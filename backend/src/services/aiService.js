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
  const tone = ball.wicket
    ? 'dramatic wicket-taking moment'
    : ball.runs >= 6
    ? 'electrifying maximum six'
    : ball.runs === 4
    ? 'crisp boundary four'
    : !ball.isLegal
    ? 'extra delivery (wide/no-ball)'
    : ball.runs === 0
    ? 'tight dot ball'
    : 'smart rotation of strike';

  const prompt = `
Write ONE vivid TV-broadcast commentary sentence (max 22 words) for this delivery.
Tone: ${tone}. Use ONLY the facts below—no invented stats.

Over ${ball.over}.${ball.ballNumber} | ${ball.batsman} vs ${ball.bowler} | Runs: ${ball.runs} | Wicket: ${ball.wicket} | Legal: ${ball.isLegal}
  `.trim();

  return callLlm(prompt, { maxTokens: 512, temperature: 0.75 });
}

async function answerMatchQuestion(question, balls, match) {
  if (!question || !String(question).trim()) {
    return 'Please ask a question about the match.';
  }
  if (!balls || balls.length === 0) {
    return "I don't have that information yet — no balls have been bowled.";
  }

  const stats = computeMatchStats(balls);
  const recentBalls = balls.slice(-30);
  const ballData = recentBalls.map(b =>
    `Inn ${b.innings} O${b.over}.${b.ballNumber}: ${b.runs}r, wkt=${b.wicket}, ${b.batsman} vs ${b.bowler}, legal=${b.isLegal}`
  ).join('\n');

  const prompt = `
Answer the fan's question using ONLY the verified match stats and recent deliveries below.
Be crisp, insightful, and cite exact numbers. If the answer isn't in the data, say "I don't have that information."

Match: ${match.name} (Innings ${match.currentInnings}, Over ${match.currentOver})
Score: ${stats.totalRuns}/${stats.totalWickets} in ${stats.overs} overs (CRR ${stats.crr}) | Boundaries: ${stats.fours}x4, ${stats.sixes}x6
Batting: ${stats.battingSummary}
Bowling: ${stats.bowlingSummary}

Latest deliveries:
${ballData}

Question: ${String(question).trim()}
  `.trim();

  return callLlm(prompt, { maxTokens: 768, temperature: 0.3 });
}

async function moderateChat(text) {
  const key = String(text || '').trim().toLowerCase();
  if (moderationCache.has(key)) {
    return moderationCache.get(key);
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
