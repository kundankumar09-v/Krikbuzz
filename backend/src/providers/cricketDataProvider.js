const axios = require('axios');
const CricketDataProvider = require('./index');

const API_BASE_URL = 'https://api.cricapi.com/v1';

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

  async getLiveMatches() {
    try {
      const response = await this.client.get('/currentMatches');
      const matches = response.data.data || [];
      // If none are strictly matchStarted=true & matchEnded=false, let's treat matches where matchStarted is true and not matchEnded as live, or fallback to all if none
      const live = matches.filter(m => m.matchStarted && !m.matchEnded);
      return (live.length > 0 ? live : matches.slice(0, 3)).map(m => this.normalizeMatch(m));
    } catch (error) {
      console.error('CricApi Error fetching matches:', error.message);
      return [];
    }
  }

  async getUpcomingMatches() {
    try {
      const response = await this.client.get('/currentMatches');
      const matches = response.data.data || [];
      const upcoming = matches.filter(m => !m.matchStarted);
      return (upcoming.length > 0 ? upcoming : matches).map(m => this.normalizeMatch(m));
    } catch (error) {
      console.error('CricApi Error fetching upcoming matches:', error.message);
      return [];
    }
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
      teams: {
        local: { name: t1Obj.name, logo: t1Obj.img },
        visitor: { name: t2Obj.name, logo: t2Obj.img }
      }
    };
  }

  async getFixture(fixtureId) {
    try {
      const response = await this.client.get('/match_info', { params: { id: fixtureId } });
      return response.data.data;
    } catch (error) {
      console.error('CricApi Error fetching fixture:', error.message);
      throw error;
    }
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
    try {
      // Fetch latest match info to get the current scorecard
      const response = await this.client.get('/match_info', { params: { id: matchId } });
      const matchData = response.data?.data;
      
      if (!matchData) {
        return { deliveries: [], cursor, match: { status: 'LIVE' } };
      }

      const normalized = this.normalizeMatch(matchData);
      
      // CricAPI free tier doesn't provide real-time ball-by-ball via a single easy endpoint usually.
      // We return the normalized match so the service can update the Match score/status.
      return { 
        deliveries: [], 
        cursor, 
        match: normalized 
      };
    } catch (error) {
      console.error('CricApi Polling Error:', error.message);
      return { deliveries: [], cursor, match: { status: 'LIVE' } };
    }
  }

  async testConnection() {
    try {
      await this.client.get('/currentMatches');
      return true;
    } catch (e) {
      return false;
    }
  }
}

module.exports = CricApiProvider;
