const axios = require('axios');
const { NVIDIA_CONFIG } = require('../config/ai');

async function callLlm(prompt) {
  try {
    const response = await axios.post(
      `${NVIDIA_CONFIG.baseUrl}/chat/completions`,
      {
        model: NVIDIA_CONFIG.model,
        messages: [
          { role: 'system', content: 'You are a helpful cricket assistant.' },
          { role: 'user', content: prompt },
        ],
        temperature: NVIDIA_CONFIG.temperature,
        max_tokens: NVIDIA_CONFIG.maxTokens,
      },
      {
        headers: {
          Authorization: `Bearer ${NVIDIA_CONFIG.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: NVIDIA_CONFIG.timeoutSeconds * 1000,
      }
    );

    const content = response.data.choices?.[0]?.message?.content;
    return content || 'AI response unavailable.';
  } catch (err) {
    console.error('NVIDIA AI error:', err.message);
    return 'AI service error.';
  }
}

async function generateBallCommentary(ball) {
  const prompt = `
You are a cricket commentator. Use ONLY the ball data provided below.
Output exactly ONE sentence of commentary. Do not invent stats or numbers not in the data.

Ball data:
- Innings: ${ball.innings}
- Over: ${ball.over}
- Ball: ${ball.ballNumber}
- Runs: ${ball.runs}
- Wicket: ${ball.wicket}
- Batsman: ${ball.batsman}
- Bowler: ${ball.bowler}
- Legal ball: ${ball.isLegal}
  `.trim();

  return callLlm(prompt);
}

async function answerMatchQuestion(question, balls, match) {
  const ballData = balls.map(b =>
    `Over ${b.over}, Ball ${b.ballNumber}: ${b.runs} runs, wicket=${b.wicket}, batsman=${b.batsman}, bowler=${b.bowler}, legal=${b.isLegal}`
  ).join('\n');

  const prompt = `
You are a cricket match assistant. Answer the question using ONLY the match data below.
Do not invent numbers or stats. If the answer is not in the data, say "I don't have that information."

Match: ${match.name} (Innings ${match.currentInnings}, Over ${match.currentOver})

Ball-by-ball data:
${ballData}

Question: ${question}
  `.trim();

  return callLlm(prompt);
}

async function moderateChat(text) {
  const prompt = `
Classify this chat message as either ABUSE or CLEAN.
Output ONLY the word ABUSE or CLEAN.

Message: "${text}"
  `.trim();

  const result = await callLlm(prompt);
  return !result.trim().toUpperCase().includes('ABUSE');
}

async function generateInningsSummary(balls) {
  const ballData = balls.map(b =>
    `Over ${b.over}, Ball ${b.ballNumber}: ${b.runs} runs, wicket=${b.wicket}, batsman=${b.batsman}, bowler=${b.bowler}`
  ).join('\n');

  const prompt = `
You are a cricket analyst. Based on the ball-by-ball data below, list 3 key highlights from this innings.
Output exactly 3 bullet points. Use only data from the balls listed.

Ball data:
${ballData}
  `.trim();

  return callLlm(prompt);
}

module.exports = {
  generateBallCommentary,
  answerMatchQuestion,
  moderateChat,
  generateInningsSummary,
};