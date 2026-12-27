const axios = require('axios');
const CricketDataProvider = require('./index');

const API_BASE_URL = 'https://cricket.sportmonks.com/api/v2.0';
const FIXTURE_INCLUDES = 'localteam,visitorteam,runs,lineup,balls,venue';
const UPCOMING_LOOKAHEAD_DAYS = 7;

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function playerName(value, players) {
  if (value && typeof value === 'object') {
    return value.fullname || value.name || players.get(String(value.id)) || 'Unknown';
  }
  if (value !== undefined && value !== null) {
    return players.get(String(value)) || String(value);
  }
  return 'Unknown';
}

function scorecardFromRuns(runs) {
  const innings = runs.map((entry, index) => {
    const overs = toNumber(entry.overs) ?? 0;
    const wholeOvers = Math.floor(overs);
    return {
      innings: toNumber(entry.inning) ?? index + 1,
      runs: toNumber(entry.score) ?? 0,
      wickets: toNumber(entry.wickets) ?? 0,
      overs,
      ballsInCurrentOver: Math.round((overs - wholeOvers) * 10),
    };
  });
  const current = innings[innings.length - 1];
  if (!current || toNumber(runs[runs.length - 1].score) === null) return null;
  const legalBalls = Math.floor(current.overs) * 6 + current.ballsInCurrentOver;

  return {
    innings,
    runs: current.runs,
    wickets: current.wickets,
    overs: current.overs,
    runRate: legalBalls > 0 ? Math.round((current.runs / (legalBalls / 6)) * 100) / 100 : 0,
    currentInnings: current.innings,
    currentOver: Math.max(
      1,
      Math.floor(current.overs) + (current.ballsInCurrentOver === 0 ? 1 : 0)
    ),
    ballsInCurrentOver: current.ballsInCurrentOver,
  };
}

class SportmonksProvider extends CricketDataProvider {
  constructor(config = {}) {
    const apiKey = config.apiKey || process.env.SPORTMONKS_API_TOKEN;
    const baseUrl = config.baseUrl || process.env.SPORTMONKS_API_BASE || API_BASE_URL;
    const pollIntervalMs = config.pollIntervalMs
      || parseInt(process.env.LIVE_DATA_POLL_INTERVAL_MS, 10)
      || 15000;
    super({ ...config, apiKey, baseUrl, pollIntervalMs });
    this.client = axios.create({
      baseURL: baseUrl,
      timeout: 10000,
      params: apiKey ? { api_token: apiKey } : {},
    });
  }

  getName() {
    return 'sportmonks';
  }

  assertConfigured() {
    if (!this.apiKey) {
      const error = new Error('SPORTMONKS_API_TOKEN is not configured');
      error.code = 'LIVE_PROVIDER_NOT_CONFIGURED';
      throw error;
    }
  }

  normalizeMatch(fixture) {
    const localTeam = fixture.localteam?.name || `Team ${fixture.localteam_id || '?'}`;
    const visitorTeam = fixture.visitorteam?.name || `Team ${fixture.visitorteam_id || '?'}`;
    const runs = asArray(fixture.runs);
    const statusText = String(fixture.status || '');
    const normalizedStatus = statusText.trim().toLowerCase();
    const startTime = Date.parse(fixture.starting_at || '');
    const isUpcoming = /^(ns|not started|scheduled|upcoming)$/.test(normalizedStatus)
      || (Number.isFinite(startTime) && startTime > Date.now());
    const isCompleted = /finished|complete|result|abandon|cancel|no.?result/i.test(statusText);
    const isLive = /innings|in progress|live|stumps/i.test(statusText)
      || (!isUpcoming && !isCompleted && Boolean(fixture.live));

    return {
      id: String(fixture.id),
      name: fixture.name || `${localTeam} vs ${visitorTeam}`,
      localTeam,
      visitorTeam,
      status: isCompleted ? 'COMPLETED' : isUpcoming ? 'UPCOMING' : isLive ? 'LIVE' : 'DELAYED',
      statusText: statusText || 'Status unavailable',
      score: runs.map((inning) => {
        const team = Number(inning.team_id) === Number(fixture.localteam_id) ? localTeam : visitorTeam;
        return `${team} ${inning.score ?? 0}/${inning.wickets ?? 0} (${inning.overs ?? 0} ov)`;
      }).join(' · '),
      startingAt: fixture.starting_at || null,
      scorecard: scorecardFromRuns(runs),
    };
  }

  async getLiveMatches() {
    this.assertConfigured();
    const response = await this.client.get('/livescores', {
      params: { include: 'localteam,visitorteam,runs' },
    });
    const fixtures = asArray(response.data?.data);
    return fixtures
      .map((fixture) => this.normalizeMatch(fixture))
      .filter((fixture) => fixture.status === 'LIVE');
  }

  async getUpcomingMatches() {
    this.assertConfigured();
    const now = new Date();
    const startsAfter = now.toISOString().slice(0, 10);
    const startsBefore = new Date(
      now.getTime() + UPCOMING_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000
    ).toISOString().slice(0, 10);
    const response = await this.client.get('/fixtures', {
      params: {
        'filter[starts_between]': `${startsAfter},${startsBefore}`,
        'filter[status]': 'NS',
        include: 'localteam,visitorteam,runs',
        sort: 'starting_at',
      },
    });
    const fixtures = asArray(response.data?.data);
    return fixtures
      .map((fixture) => this.normalizeMatch(fixture))
      .filter((fixture) => (
        fixture.status === 'UPCOMING'
        && Number.isFinite(Date.parse(fixture.startingAt))
        && Date.parse(fixture.startingAt) > Date.now()
      ))
      .sort((left, right) => Date.parse(left.startingAt) - Date.parse(right.startingAt));
  }

  async getFixture(fixtureId) {
    this.assertConfigured();
    const response = await this.client.get(`/fixtures/${encodeURIComponent(fixtureId)}`, {
      params: { include: FIXTURE_INCLUDES },
    });
    const fixture = response.data?.data;
    if (!fixture || String(fixture.id) !== String(fixtureId)) {
      throw new Error('The provider did not return the requested fixture');
    }
    return fixture;
  }

  normalizeDelivery(delivery, fixture, players) {
    const score = delivery.score || {};
    const notation = toNumber(delivery.ball);
    const notationOver = notation === null ? null : Math.floor(notation);
    const notationBall = notation === null ? null : Math.round((notation - notationOver) * 10);
    const over = toNumber(delivery.over ?? delivery.over_number) ?? notationOver;
    const ballNumber = toNumber(delivery.ball_number ?? delivery.ballNumber) ?? notationBall;
    const inningValue = delivery.inning ?? delivery.innings ?? delivery.inning_number;
    const inningFromTeam = asArray(fixture.runs).find(
      (inning) => Number(inning.team_id) === Number(delivery.team_id)
    )?.inning;
    const inningMatch = typeof inningValue === 'string' ? inningValue.match(/\d+/) : null;
    const innings = toNumber(inningValue) ?? toNumber(inningMatch?.[0]) ?? toNumber(inningFromTeam) ?? 1;
    const eventName = `${score.name || ''} ${delivery.extra_type || ''}`.toLowerCase();
    const explicitLegal = delivery.is_legal ?? delivery.isLegal;
    const isLegal = explicitLegal === undefined
      ? !/\bwide\b|\bwides\b|\bno[\s-]?ball\b|\bnoball\b/.test(eventName)
      : Boolean(explicitLegal);
    const eventId = delivery.id ?? delivery.event_id
      ?? `${fixture.id}:${innings}:${over}:${ballNumber}`;
    const scoreRuns = toNumber(score.runs ?? delivery.runs) ?? 0;
    const batsmanId = delivery.batsman_id ?? delivery.batsman?.id;
    const bowlerId = delivery.bowler_id ?? delivery.bowler?.id;
    const nonStriker = delivery.non_striker ?? delivery.nonStriker ?? delivery.non_striker_id;

    if (over === null || ballNumber === null) return null;

    return {
      id: String(eventId),
      innings,
      over,
      ballNumber,
      isLegal,
      runs: scoreRuns,
      wicket: Boolean(score.is_wicket ?? delivery.is_wicket ?? delivery.wicket),
      batsman: playerName(delivery.batsman ?? batsmanId, players),
      bowler: playerName(delivery.bowler ?? bowlerId, players),
      nonStriker: playerName(nonStriker, players),
      occurredAt: delivery.updated_at || delivery.created_at || fixture.updated_at || null,
      rawPayload: delivery,
    };
  }

  async pollDeliveries(matchId, cursor, fixture = null) {
    const liveFixture = fixture || await this.getFixture(matchId);
    const players = new Map(asArray(liveFixture.lineup).map((player) => [
      String(player.id),
      player.fullname || player.name || 'Unknown',
    ]));
    const deliveries = asArray(liveFixture.balls)
      .map((delivery) => this.normalizeDelivery(delivery, liveFixture, players))
      .filter(Boolean)
      .sort((left, right) => (
        left.innings - right.innings
        || left.over - right.over
        || left.ballNumber - right.ballNumber
        || left.id.localeCompare(right.id)
      ));

    return {
      deliveries,
      cursor: deliveries.length ? deliveries[deliveries.length - 1].id : cursor,
      match: this.normalizeMatch(liveFixture),
    };
  }

  async testConnection() {
    await this.getLiveMatches();
    return true;
  }
}

module.exports = SportmonksProvider;
