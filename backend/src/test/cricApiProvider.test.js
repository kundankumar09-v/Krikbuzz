jest.mock('axios', () => ({
  create: jest.fn(),
}));

const axios = require('axios');
const CricApiProvider = require('../providers/cricketDataProvider');

describe('CricApiProvider', () => {
  let get;

  beforeEach(() => {
    get = jest.fn();
    axios.create.mockReturnValue({ get });
  });

  test('includes only actual live matches and normalizes the provider score', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          {
            id: 'live-1',
            name: 'England vs India',
            matchStarted: true,
            matchEnded: false,
            teams: ['England', 'India'],
            score: [{ inning: 1, r: 142, w: 3, o: 18.2 }],
          },
          {
            id: 'upcoming-1',
            matchStarted: false,
            matchEnded: false,
            teams: ['Team A', 'Team B'],
          },
          {
            id: 'complete-1',
            matchStarted: true,
            matchEnded: true,
            teams: ['Team C', 'Team D'],
          },
        ],
      },
    });

    const provider = new CricApiProvider({ apiKey: 'test-token' });
    const matches = await provider.getLiveMatches();

    expect(matches).toHaveLength(1);
    expect(matches[0]).toEqual(expect.objectContaining({
      id: 'live-1',
      status: 'LIVE',
      scorecard: expect.objectContaining({
        runs: 142,
        wickets: 3,
        overs: 18.2,
        runRate: 7.75,
        currentInnings: 1,
        currentOver: 18,
        ballsInCurrentOver: 2,
      }),
    }));
  });

  test('does not invent live matches when the provider has no in-progress fixtures', async () => {
    get.mockResolvedValue({ data: { data: [] } });

    const provider = new CricApiProvider({ apiKey: 'test-token' });

    await expect(provider.getLiveMatches()).resolves.toEqual([]);
    await expect(provider.getUpcomingMatches()).resolves.toEqual([]);
  });

  test('surfaces provider failures instead of reporting an empty fixture list', async () => {
    get.mockRejectedValue(new Error('Provider request failed'));
    const provider = new CricApiProvider({ apiKey: 'test-token' });

    await expect(provider.getLiveMatches()).rejects.toThrow('Provider request failed');
  });

  test('reports missing credentials before making requests', async () => {
    const provider = new CricApiProvider({ apiKey: '' });

    await expect(provider.getLiveMatches()).rejects.toMatchObject({
      code: 'LIVE_PROVIDER_NOT_CONFIGURED',
    });
    expect(get).not.toHaveBeenCalled();
  });
});
