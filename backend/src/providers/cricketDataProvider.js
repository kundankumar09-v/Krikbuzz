const axios = require('axios');
const CricketDataProvider = require('./index');

const API_BASE_URL = 'https://api.cricapi.com/v1';

function scorecardFromMatch(match) {
  const innings = Array.isArray(match.score) ? match.score : [];
  const current = innings[innings.length - 1];
  if (!current || current.r === undefined || current.r === null || !Number.isFinite(Number(current.r))) return null;

  const notation = Number(current.o) || 0;
  const wholeOvers = Math.floor(notation);
  const ballsInCurrentOver = Math.round((notation - wholeOvers) * 10);
  const legalBalls = wholeOvers * 6 + ballsInCurrentOver;
  const runs = Number(current.r);

  return {
    innings: innings.map((score, index) => ({
      innings: Number(score.inning) || index + 1,
      runs: Number(score.r) || 0,
      wickets: Number(score.w) || 0,
      overs: Number(score.o) || 0,
    })),
    runs,
    wickets: Number(current.w) || 0,
    overs: notation,
    runRate: legalBalls > 0 ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0,
    currentInnings: Number(current.inning) || innings.length,
    currentOver: Math.max(1, wholeOvers + (ballsInCurrentOver === 0 ? 1 : 0)),
    ballsInCurrentOver,
  };
}

class CricApiProvider extends CricketDataProvider {
  constructor(config = {}) {
    const apiKey = config.apiKey || process.env.CRICKET_API_KEY;
    const baseUrl = config.baseUrl || API_BASE_URL;
    const pollIntervalMs = config.pollIntervalMs || 30000;
    super({ ...config, apiKey, baseUrl, pollIntervalMs });
    this.client = axios.create({
      baseURL: baseUrl,
      timeout: 10000,
      params: { apikey: apiKey },
    });
  }

  getName() {
    return 'cricapi';
  }

  assertConfigured() {
    if (!this.apiKey) {
      const error = new Error('CRICKET_API_KEY is not configured');
      error.code = 'LIVE_PROVIDER_NOT_CONFIGURED';
      throw error;
    }
  }

  async getLiveMatches() {
    this.assertConfigured();
    const response = await this.client.get('/currentMatches');
    const matches = response.data?.data;
    if (!Array.isArray(matches)) throw new Error('CricAPI returned an invalid current matches response');
    return matches
      .filter((match) => match.matchStarted === true && match.matchEnded === false)
      .map((match) => this.normalizeMatch(match));
  }

  async getUpcomingMatches() {
    this.assertConfigured();
    const response = await this.client.get('/currentMatches');
    const matches = response.data?.data;
    if (!Array.isArray(matches)) throw new Error('CricAPI returned an invalid current matches response');
    return matches
      .filter((match) => match.matchStarted === false && match.matchEnded === false)
      .map((match) => this.normalizeMatch(match));
  }

  normalizeMatch(match) {
    const t1Obj = match.teamInfo?.[0] || { name: match.teams?.[0] || 'Team A', img: '' };
    const t2Obj = match.teamInfo?.[1] || { name: match.teams?.[1] || 'Team B', img: '' };
    const s1 = match.score?.[0] ? `${match.score[0].r}/${match.score[0].w} (${match.score[0].o})` : '';
    const s2 = match.score?.[1] ? `${match.score[1].r}/${match.score[1].w} (${match.score[1].o})` : '';

    return {
      id: String(match.id),
      name: match.name || `${t1Obj.name} vs ${t2Obj.name}`,
      localTeam: t1Obj.name,
      visitorTeam: t2Obj.name,
      status: match.matchEnded ? 'COMPLETED' : (match.matchStarted ? 'LIVE' : 'UPCOMING'),
      statusText: match.status || 'Status unavailable',
      score: [s1, s2].filter(Boolean).join(' · '),
      startingAt: match.dateTimeGMT || null,
      scorecard: scorecardFromMatch(match),
      teams: {
        local: { name: t1Obj.name, logo: t1Obj.img },
        visitor: { name: t2Obj.name, logo: t2Obj.img }
      }
    };
  }

  async getFixture(fixtureId) {
    this.assertConfigured();
    const response = await this.client.get('/match_info', { params: { id: fixtureId } });
    return response.data?.data || null;
  }

  normalizeDelivery(delivery) {
    return {
      innings: delivery.innings,
      over: delivery.over,
      ballNumber: delivery.ballNumber,
      runs: delivery.runs,
      batsman: delivery.batsman,
      bowler: delivery.bowler,
      isLegal: true,
      providerEventId: delivery.id,
      occurredAt: new Date()
    };
  }

  async pollDeliveries(matchId, cursor) {
    const matchData = await this.getFixture(matchId);
    if (!matchData) throw new Error('CricAPI did not return the requested match');

    return {
      deliveries: [],
      cursor,
      match: this.normalizeMatch(matchData),
    };
  }

  async testConnection() {
    await this.getLiveMatches();
    return true;
  }
}

module.exports = CricApiProvider;
