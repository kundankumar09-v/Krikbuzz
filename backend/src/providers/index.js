/**
 * Provider adapter interface for live cricket data.
 * Concrete implementations must extend this base class.
 *
 * Each provider must:
 * 1. Implement normalizeDelivery() to convert provider-specific data to Ball model fields
 * 2. Implement pollDeliveries() to fetch new deliveries since last cursor
 * 3. Handle authentication via environment variables
 */
class CricketDataProvider {
  constructor(config = {}) {
    this.apiKey = config.apiKey || process.env.CRICKET_API_KEY;
    this.baseUrl = config.baseUrl;
    this.pollIntervalMs = config.pollIntervalMs || parseInt(process.env.CRICKET_POLL_INTERVAL_MS, 10) || 3000;
    this.maxRequestsPerMinute = config.maxRequestsPerMinute || 60;
  }

  /**
   * Get the provider name/identifier.
   * @returns {string}
   */
  getName() {
    throw new Error('getName() must be implemented by subclass');
  }

  /**
   * Normalize provider delivery to standard Ball format.
   * Override this in subclasses.
   *
   * @param {object} delivery - Raw delivery from provider
   * @returns {object} Normalized ball object with:
   *   - innings, over, ballNumber, isLegal, runs, wicket
   *   - batsman, bowler, nonStriker
   *   - providerEventId, occurredAt
   */
  normalizeDelivery(delivery) {
    throw new Error('normalizeDelivery() must be implemented by subclass');
  }

  /**
   * Poll for new deliveries since a cursor position.
   * Override this in subclasses.
   *
   * @param {string} matchId - The match identifier
   * @param {string} cursor - Last known position (match-specific)
   * @returns {Promise<{deliveries: object[], cursor: string}>}
   */
  async pollDeliveries(matchId, cursor) {
    throw new Error('pollDeliveries() must be implemented by subclass');
  }

  /**
   * Validate a delivery object.
   * Returns true if valid, throws Error with reason if invalid.
   *
   * @param {object} delivery
   * @returns {boolean}
   */
  validateDelivery(delivery) {
    const required = ['innings', 'over', 'ballNumber', 'batsman', 'bowler'];
    for (const field of required) {
      if (delivery[field] === undefined || delivery[field] === null) {
        return false;
      }
    }

    if (delivery.over < 1 || delivery.over > 20) {
      return false;
    }

    if (delivery.ballNumber < 1 || delivery.ballNumber > 6) {
      return false;
    }

    if (delivery.runs < 0 || delivery.runs > 6) {
      return false;
    }

    return true;
  }

  /**
   * Check if the provider is properly configured.
   * @returns {boolean}
   */
  isConfigured() {
    return !!this.apiKey && !!this.baseUrl;
  }

  /**
   * Test the connection to the provider API.
   * @returns {Promise<boolean>}
   */
  async testConnection() {
    throw new Error('testConnection() must be implemented by subclass');
  }
}

module.exports = CricketDataProvider;