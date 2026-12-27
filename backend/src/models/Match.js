const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, enum: ['LIVE', 'COMPLETED', 'DELAYED'], default: 'LIVE' },
  currentInnings: { type: Number, default: 1 },
  currentOver: { type: Number, default: 1 },
  lockedOvers: { type: [String], default: [] },

  // Provider state fields
  dataSource: { type: String, default: 'simulator' }, // 'simulator', 'sportmonks'
  providerCursor: { type: String, required: false }, // For streaming provider state
  providerLastFetched: { type: Date, required: false }, // Last poll time
  providerStatus: { type: String, default: 'active' }, // 'active', 'lagging', 'stopped'
  providerScorecard: { type: mongoose.Schema.Types.Mixed, required: false },
}, { _id: false });

module.exports = mongoose.model('Match', matchSchema);