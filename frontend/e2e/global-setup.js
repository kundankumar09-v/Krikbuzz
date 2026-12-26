// Playwright global setup: starts MongoDB + Redis + backend (+ simulator) +
// frontend before E2E tests, and stops them afterwards.
// This makes signup/login/logout and match-centre flows genuinely end-to-end.

import { execSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const PID_FILE = path.join(os.tmpdir(), 'krikbuzz-e2e-pids.json');

function waitFor(url, timeoutMs = 90000, intervalMs = 1000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {}
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for ${url}`));
      }
      setTimeout(attempt, intervalMs);
    };
    attempt();
  });
}

export default async () => {
  // 1. Start MongoDB + Redis via Docker Compose.
  execSync('docker compose up -d mongodb redis', {
    cwd: ROOT,
    stdio: 'ignore',
  });

  // 2. Start the backend with the simulator so live match data exists without
  //    needing a SportMonks token.
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const backendProc = spawn(
    npmCmd,
    ['run', 'dev'],
    {
      cwd: path.join(ROOT, 'backend'),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: '8080',
        MONGODB_URI: 'mongodb://localhost:27017/krikbuzz',
        REDIS_URL: 'redis://localhost:6379',
        JWT_SECRET: 'e2e-secret-key-min-32-chars-long-for-tests',
        CLIENT_URL: 'http://localhost:5173',
        LIVE_DATA_PROVIDER: 'simulator',
        SPORTMONKS_API_TOKEN: '',
        NVIDIA_API_KEY: '',
      },
      stdio: 'ignore',
    }
  );
  backendProc.unref();

  // Wait for backend health.
  await waitFor('http://localhost:8080/api/health');

  // Seed an authenticated user so the signup/login/logout flow can use an
  // existing account (avoids "email already registered" on repeated runs).
  await fetch('http://localhost:8080/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'e2e-mobile@example.com',
      password: 'password123',
      name: 'E2E Mobile Tester',
    }),
  }).catch(() => {}); // ignore if user already exists

  // 3. Start the frontend dev server (proxies /api to backend:8080).
  const frontendProc = spawn(npmCmd, ['run', 'dev'], {
    cwd: path.join(ROOT, 'frontend'),
    env: { ...process.env, PORT: '5173' },
    stdio: 'ignore',
  });
  frontendProc.unref();

  await waitFor('http://localhost:5173');

  fs.writeFileSync(
    PID_FILE,
    JSON.stringify({ backend: backendProc.pid, frontend: frontendProc.pid })
  );
};
