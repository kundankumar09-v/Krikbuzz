// Playwright global teardown: stops the backend/frontend processes started by
// global-setup.js so ports are freed after the E2E run.

import fs from 'fs';
import path from 'path';
import os from 'os';

const PID_FILE = path.join(os.tmpdir(), 'krikbuzz-e2e-pids.json');

export default async () => {
  try {
    const pids = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
    for (const [, pid] of Object.entries(pids)) {
      try {
        process.kill(pid, 'SIGTERM');
        // eslint-disable-next-line no-empty
      } catch {}
    }
  } catch {}
  try {
    fs.unlinkSync(PID_FILE);
  } catch {}
};
