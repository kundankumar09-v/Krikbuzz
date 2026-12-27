jest.mock('axios', () => ({
  create: jest.fn(),
}));

const axios = require('axios');
const SportmonksProvider = require('../providers/sportmonksProvider');

describe('SportmonksProvider', () => {
  let get;

  beforeEach(() => {
    get = jest.fn();
    axios.create.mockReturnValue({ get });
  });

  test('requires a provider token before making live API requests', async () => {
    const provider = new SportmonksProvider({ apiKey: '' });

    await expect(provider.getLiveMatches()).rejects.toMatchObject({
      code: 'LIVE_PROVIDER_NOT_CONFIGURED',
    });
    expect(get).not.toHaveBeenCalled();
  });

  test('normalizes live fixtures and scores for the match selector', async () => {
    get.mockResolvedValue({
      data: {
        data: [{
          id: 67365,
          live: true,
          status: '1st Innings',
          localteam_id: 38,
          visitorteam_id: 42,
          localteam: { name: 'England' },
          visitorteam: { name: 'New Zealand' },
          runs: [{ team_id: 42, score: 135, wickets: 0, overs: 34.2 }],
        }],
      },
    });

    const provider = new SportmonksProvider({ apiKey: 'test-token' });
    const matches = await provider.getLiveMatches();

    expect(matches).toEqual([expect.objectContaining({
      id: '67365',
      name: 'England vs New Zealand',
      status: 'LIVE',
      score: 'New Zealand 135/0 (34.2 ov)',
      scorecard: expect.objectContaining({
        runs: 135,
        wickets: 0,
        overs: 34.2,
        currentOver: 34,
        ballsInCurrentOver: 2,
      }),
    })]);
    expect(get).toHaveBeenCalledWith('/livescores', {
      params: { include: 'localteam,visitorteam,runs' },
    });
  });

  test('lists upcoming fixtures separately even when SportMonks marks them live', async () => {
    const now = Date.now();
    const soon = new Date(now + 60 * 60 * 1000).toISOString();
    const later = new Date(now + 2 * 60 * 60 * 1000).toISOString();
    const past = new Date(now - 60 * 60 * 1000).toISOString();
    get.mockResolvedValue({
      data: {
        data: [
          {
            id: 3,
            live: true,
            status: 'NS',
            starting_at: later,
            localteam: { name: 'Team C' },
            visitorteam: { name: 'Team D' },
          },
          {
            id: 2,
            live: true,
            status: 'NS',
            starting_at: soon,
            localteam: { name: 'Team A' },
            visitorteam: { name: 'Team B' },
          },
          {
            id: 4,
            live: false,
            status: 'Finished',
            starting_at: later,
            localteam: { name: 'Team E' },
            visitorteam: { name: 'Team F' },
          },
          {
            id: 5,
            live: false,
            status: 'NS',
            starting_at: past,
            localteam: { name: 'Team G' },
            visitorteam: { name: 'Team H' },
          },
        ],
      },
    });

    const provider = new SportmonksProvider({ apiKey: 'test-token' });
    const matches = await provider.getUpcomingMatches();

    expect(matches.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: '2', status: 'UPCOMING' },
      { id: '3', status: 'UPCOMING' },
    ]);
    expect(get).toHaveBeenCalledWith('/fixtures', {
      params: expect.objectContaining({
        'filter[status]': 'NS',
        include: 'localteam,visitorteam,runs',
        sort: 'starting_at',
      }),
    });
  });

  test('maps deliveries in chronological order and resolves player names', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          id: 67365,
          live: true,
          status: '1st Innings',
          localteam_id: 38,
          visitorteam_id: 42,
          localteam: { name: 'England' },
          visitorteam: { name: 'New Zealand' },
          runs: [{ team_id: 42, inning: 1, score: 1, wickets: 0, overs: 34.2 }],
          lineup: [
            { id: 205, fullname: 'Tom Latham' },
            { id: 4817, fullname: 'Devon Conway' },
            { id: 424, fullname: 'Jofra Archer' },
          ],
          balls: [
            {
              id: 2,
              ball: 34.2,
              team_id: 42,
              batsman_id: 4817,
              bowler_id: 424,
              score: { name: 'No Run', runs: 0, is_wicket: false },
            },
            {
              id: 1,
              ball: 34.1,
              team_id: 42,
              batsman_id: 205,
              bowler_id: 424,
              score: { name: 'Wide', runs: 1, is_wicket: false },
            },
          ],
        },
      },
    });

    const provider = new SportmonksProvider({ apiKey: 'test-token' });
    const result = await provider.pollDeliveries('67365');

    expect(result.deliveries).toEqual([
      expect.objectContaining({
        id: '1',
        innings: 1,
        over: 34,
        ballNumber: 1,
        isLegal: false,
        runs: 1,
        batsman: 'Tom Latham',
        bowler: 'Jofra Archer',
      }),
      expect.objectContaining({
        id: '2',
        over: 34,
        ballNumber: 2,
        isLegal: true,
        batsman: 'Devon Conway',
      }),
    ]);
    expect(result.match.name).toBe('England vs New Zealand');
    expect(get).toHaveBeenCalledWith('/fixtures/67365', {
      params: { include: 'localteam,visitorteam,runs,lineup,balls,venue' },
    });
  });
});
