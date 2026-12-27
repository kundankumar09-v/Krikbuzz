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
const MATCH_DATA_REFUSAL = 'I don’t have that information from recorded match data.';

function refusal() {
  return MATCH_DATA_REFUSAL;
}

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
  const allBalls = Array.isArray(balls) ? balls : [];
  const currentInnings = Number(match?.currentInnings)
    || (allBalls.length ? allBalls[allBalls.length - 1].innings : 1);
  const inningsBalls = allBalls.filter((ball) => ball.innings === currentInnings);

  if (inningsBalls.length > 0) {
    const stats = computeMatchStats(inningsBalls);
    const batterStats = new Map();
    for (const ball of inningsBalls) {
      if (!ball.batsman) continue;
      batterStats.set(ball.batsman, (batterStats.get(ball.batsman) || 0) + (ball.runs || 0));
    }
    const topBatter = [...batterStats.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

    if (/top scorer|most runs|leading scorer/.test(normalized)) {
      return topBatter ? `${topBatter[0]} is the top scorer with ${topBatter[1]} recorded runs.` : refusal();
    }
    if (/\bscore\b|total runs|current score/.test(normalized)) {
      return `The score is ${stats.totalRuns}/${stats.totalWickets} in ${stats.overs} overs.`;
    }
    if (/required run rate|rrr|runs needed|needed to win|target/.test(normalized)) {
      const target = match?.target;
      const oversLimit = match?.oversLimit;
      if (target === undefined || target === null || oversLimit === undefined || oversLimit === null
        || !Number.isFinite(Number(target)) || !Number.isFinite(Number(oversLimit)) || Number(oversLimit) <= 0) {
        return refusal();
      }
      const legalBalls = inningsBalls.filter((ball) => ball.isLegal).length;
      const remainingBalls = Math.max(0, Number(oversLimit) * 6 - legalBalls);
      if (remainingBalls === 0) return refusal();
      const runsNeeded = Math.max(0, Number(target) - stats.totalRuns);
      const rrr = ((runsNeeded / remainingBalls) * 6).toFixed(2);
      return `Recorded target: ${Number(target)}. Runs needed: ${runsNeeded} off ${remainingBalls} balls. Required Run Rate: ${rrr}.`;
    }
    if (/run rate|runrate|crr/.test(normalized)) {
      return `The current run rate is ${stats.crr}.`;
    }
    if (/wicket/.test(normalized)) {
      return `There ${stats.totalWickets === 1 ? 'is' : 'are'} ${stats.totalWickets} wicket${stats.totalWickets === 1 ? '' : 's'} recorded.`;
    }
    if (/first.*out|first.*wicket/.test(normalized)) {
      const firstWkt = inningsBalls.find(b => b.wicket);
      return firstWkt ? `${firstWkt.batsman} was the first batter out (O${firstWkt.over}.${firstWkt.ballNumber}, bowled by ${firstWkt.bowler}).` : 'No wickets have fallen yet.';
    }
    if (/projected score|projection|predict score/.test(normalized)) {
      const recordedOversLimit = match?.oversLimit;
      const oversLimit = Number(recordedOversLimit);
      if (recordedOversLimit === undefined || recordedOversLimit === null
        || !Number.isFinite(oversLimit) || oversLimit <= 0 || inningsBalls.filter((ball) => ball.isLegal).length === 0) {
        return refusal();
      }
      const projected = (Number(stats.crr) * oversLimit).toFixed(0);
      return `At the recorded current run rate of ${stats.crr}, the estimated score at ${oversLimit} overs is ${projected}.`;
    }
  }

  const scorecard = match?.providerScorecard;
  const hasProviderScore = scorecard
    && scorecard.runs !== undefined
    && scorecard.runs !== null
    && Number.isFinite(Number(scorecard.runs));
  if (hasProviderScore) {
    if (/\bscore\b|total runs|current score/.test(normalized)) {
      const hasWickets = scorecard.wickets !== undefined
        && scorecard.wickets !== null
        && Number.isFinite(Number(scorecard.wickets));
      const score = hasWickets ? `${scorecard.runs}/${scorecard.wickets}` : `${scorecard.runs} runs`;
      const overs = scorecard.overs === undefined || scorecard.overs === null
        ? ''
        : ` in ${scorecard.overs} overs`;
      return `The recorded score is ${score}${overs}.`;
    }
    if (/run rate|runrate|crr/.test(normalized)
      && scorecard.runRate !== undefined
      && scorecard.runRate !== null
      && Number.isFinite(Number(scorecard.runRate))) {
      return `The recorded current run rate is ${Number(scorecard.runRate).toFixed(2)}.`;
    }
    if (/wicket/.test(normalized)
      && scorecard.wickets !== undefined
      && scorecard.wickets !== null
      && Number.isFinite(Number(scorecard.wickets))) {
      return `${scorecard.wickets} wicket${Number(scorecard.wickets) === 1 ? '' : 's'} are recorded.`;
    }
  }

  if (/status/.test(normalized) && match?.status) {
    return `The recorded match status is ${match.status}.`;
  }
  if (/teams|who is playing|playing/.test(normalized)) {
    const first = match?.teams?.local?.name || match?.localTeam;
    const second = match?.teams?.visitor?.name || match?.visitorTeam;
    if (first && second) return `This match is between ${first} and ${second}.`;
  }

  return refusal();
}

function isKnownAbusive(text) {
  const key = String(text || '').trim().toLowerCase();
  const normalized = key.replace(/[^a-z0-9]/g, '');
  return /(idiot|stupid|moron|filthy|fuck|shit|bitch|bastard|asshole|dick|pussy|cunt|slut|wanker|twat|kill.?yourself|kys|go.?die|i.?hope.?you.?die|worthless|trash|loser|hate.?you|shut.?up.?idiot|retard|dumb.?ass|jack.?off)/i.test(normalized)
    || /\b(idiot|stupid|moron|filthy|fuck|shit|bitch|bastard|asshole|dick|pussy|cunt|slut|wanker|twat|retard|dumbass)\b/i.test(key)
    || /f\*+\s*you|f\*k|s\*+t|b\*+tch|a\*\*hole|s\.h\.i\.t|f\*\*\*\s*you/i.test(key);
}

function moderateDeterministically(text) {
  const key = String(text || '').trim().toLowerCase();
  if (!key) return true;
  if (isKnownAbusive(key)) return false;
  return true;
}

function cacheModeration(key, result) {
  if (moderationCache.size >= MODERATION_CACHE_MAX) {
    moderationCache.delete(moderationCache.keys().next().value);
  }
  moderationCache.set(key, result);
  return result;
}

async function moderateChat(text) {
  const key = String(text || '').trim().toLowerCase();
  if (moderationCache.has(key)) return moderationCache.get(key);
  if (isKnownAbusive(key)) return cacheModeration(key, false);
  if (!NVIDIA_CONFIG.apiKey) return cacheModeration(key, moderateDeterministically(key));

  const prompt = `
Classify whether this fan chat message contains clear, explicit abuse: targeted harassment,
insults, slurs, threats, or profanity directed at someone.
Ordinary questions, greetings, cricket banter, disagreement, off-topic conversation,
and messages in any language are CLEAN. Do not infer abuse from unfamiliar words or
from the message not being about cricket. Output only ABUSE or CLEAN.

Message (JSON string): ${JSON.stringify(text)}
  `.trim();

  const result = await callLlm(prompt, {
    maxTokens: 32,
    temperature: 0,
    systemPrompt: 'You are a strict chat moderator. Reply only ABUSE or CLEAN.',
  });

  const classification = typeof result === 'string' ? result.trim().toUpperCase() : '';
  if (classification === 'ABUSE') return cacheModeration(key, false);
  if (classification === 'CLEAN') return cacheModeration(key, true);
  return cacheModeration(key, moderateDeterministically(key));
}

async function generateInningsSummary(balls) {
  if (!balls || balls.length === 0) {
    return 'No balls recorded yet for an innings summary.';
  }

  const stats = computeMatchStats(balls);
  const topBatter = stats.battingSummary === 'No batting data yet'
    ? 'No batter names are recorded'
    : stats.battingSummary.split('; ')[0];
  return [
    `• The innings recorded ${stats.totalRuns}/${stats.totalWickets} from ${stats.overs} overs.`,
    `• The delivery log contains ${stats.fours} fours and ${stats.sixes} sixes.`,
    `• Leading batter in recorded deliveries: ${topBatter}.`,
  ].join('\n');
}

module.exports = {
  generateBallCommentary,
  answerMatchQuestion,
  moderateChat,
  generateInningsSummary,
};
