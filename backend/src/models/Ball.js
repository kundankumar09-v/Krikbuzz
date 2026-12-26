const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  seq: { type: Number, required: true, index: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  ballNumber: { type: Number, required: true },
  isLegal: { type: Boolean, required: true },
  runs: { type: Number, required: true },
  wicket: { type: Boolean, default: false },
  batsman: { type: String, required: true },
  bowler: { type: String, required: true },
  nonStriker: { type: String, required: true },
  commentary: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },

  // Provider fields for live data integration
  provider: { type: String, required: false }, // 'simulator', 'cricketdata', etc.
  providerEventId: { type: String, required: false }, // Unique ID from provider
  occurredAt: { type: Date, required: false }, // When the ball was bowled in provider time
  rawPayload: { type: mongoose.Schema.Types.Mixed, required: false }, // Original provider data
}, { collection: 'balls' });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
// Deduplicate provider replays
ballSchema.index(
  { matchId: 1, provider: 1, providerEventId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      provider: { $type: 'string' },
      providerEventId: { $type: 'string' },
    },
  }
);

module.exports = mongoose.model('Ball', ballSchema);