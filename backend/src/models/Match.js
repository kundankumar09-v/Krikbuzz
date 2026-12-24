const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, enum: ['LIVE', 'COMPLETED'], default: 'LIVE' },
  currentInnings: { type: Number, default: 1 },
  currentOver: { type: Number, default: 1 },
  lockedOvers: { type: [String], default: [] },
}, { _id: false });

module.exports = mongoose.model('Match', matchSchema);