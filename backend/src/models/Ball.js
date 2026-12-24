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
}, { collection: 'balls' });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

module.exports = mongoose.model('Ball', ballSchema);