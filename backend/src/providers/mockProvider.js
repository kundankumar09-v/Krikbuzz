/**
 * Mock provider for testing and development.
 * Returns no deliveries by default - concrete mock implementations
 * can be added per use case.
 */
const CricketDataProvider = require('./index');

class MockProvider extends CricketDataProvider {
  getName() {
    return 'mock';
  }

  async pollDeliveries(matchId, cursor) {
    // Base mock returns no deliveries
    return { deliveries: [], cursor };
  }

  normalizeDelivery(delivery) {
    return {
      innings: delivery.innings,
      over: delivery.over,
      ballNumber: delivery.ballNumber,
      isLegal: delivery.isLegal !== undefined ? delivery.isLegal : true,
      runs: delivery.runs || 0,
      wicket: delivery.wicket || false,
      batsman: delivery.batsman,
      bowler: delivery.bowler,
      nonStriker: delivery.nonStriker,
      providerEventId: delivery.id || delivery.eventId,
      occurredAt: delivery.occurredAt ? new Date(delivered.occurredAt) : new Date(),
      rawPayload: delivery,
    };
  }

  async testConnection() {
    return true; // Mock always "connected"
  }
}

module.exports = MockProvider;