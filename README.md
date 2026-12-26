# Krikbuzz Live

A real-time cricket match centre with AI commentary, predictions, fan chat, and "Ask the match" Q&A.

**Repo:** https://github.com/kundankumar09-v/Krikbuzz.git

## Architecture

- **Backend:** Node.js + Express, MongoDB (Mongoose), Native WebSockets (`ws`)
- **Frontend:** React 18, Vite, Tailwind CSS
- **LLM:** NVIDIA NIM (OpenAI-compatible chat completions)
- **Auth:** JWT Bearer tokens with FAN / ADMIN roles
- **System Architecture:** See [architecture.md](architecture.md) for detailed documentation on distributed rate limiting, pub/sub lifecycle, and test teardown fixes.

## Project Structure

```
krikbuzz-live/
├── backend/           # Express + MongoDB API + WebSocket hub
├── frontend/          # React + Vite + Tailwind
└── README.md
```

## Prerequisites

- Node.js 18+
- MongoDB (local or Atlas)
- NVIDIA API key (for LLM features)

## Backend Setup

```bash
cd backend

# Copy env example
cp .env.example .env

# Edit .env with your values:
#   MONGODB_URI=mongodb://localhost:27017/krikbuzz
#   JWT_SECRET=your-secret-key-min-32-chars
#   NVIDIA_API_KEY=your-nvidia-api-key
#   SPORTMONKS_API_TOKEN=your-sportmonks-api-token

# Install dependencies
npm install

# Run in development
npm run dev

# Or production
npm start
```

Backend runs on `http://localhost:8080`.

`npm run dev` starts only the backend; it does not start Redis. For local
development, start Redis from the repository root with:

```bash
docker compose up -d redis
```

The backend connects to `redis://localhost:6379` by default and retries if
Redis starts later. Without Redis, single-instance chat and WebSocket traffic
continue in local-memory mode; `/api/health` reports the Redis and rate-limiter
states. To run the full container stack instead, use `docker compose up --build`.
Docker Compose reads its substitutions from the repository-root `.env`, not
`backend/.env`; copy the root `.env.example` and set `JWT_SECRET` and any
provider keys there before starting the full stack.

Live fixtures and ball-by-ball updates use SportMonks Cricket. Set
`SPORTMONKS_API_TOKEN` in `backend/.env`; the backend polls the selected live
fixture every 15 seconds by default. The match centre also lists upcoming
fixtures for the next 7 days when available. Without a token, it reports that
live data is not configured rather than showing generated demo data.
Only fixtures reported as in progress are selectable. The scorecard uses the
provider's current innings score when available; it does not substitute
simulated scores if the provider has no verified score.
Set `LIVE_DATA_PROVIDER=simulator` only when you intentionally want the demo
simulator.

## Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies API requests to `http://localhost:8080`.

## API Contract

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `GET /api/health` | GET | Public | Health check → `{ "status": "ok" }` |
| `POST /api/auth/signup` | POST | Public | `{email, password, name}` → `{token, user}` |
| `POST /api/auth/login` | POST | Public | `{email, password}` → `{token, user}` |
| `GET /api/matches` | GET | Bearer | List all matches |
| `GET /api/matches/:id` | GET | Bearer | Get match details |
| `GET /api/matches/:id/balls?since=<seq>` | GET | Bearer | Balls after seq |
| `GET /api/matches/:id/scorecard` | GET | Bearer | Current scorecard |
| `GET /api/live/matches` | GET | Bearer | Live fixtures and upcoming fixtures for the next 7 days |
| `POST /api/live/matches/select` | POST | Bearer | `{fixtureId}` - select a live fixture |
| `WS /ws?matchId=<id>&since=<seq>&token=<jwt>` | WS | Token in query | Real-time ball feed with replay |
| `POST /api/matches/:id/predictions` | POST | Bearer (FAN) | `{innings, over, bucket}` |
| `GET /api/matches/:id/predictions?innings=&over=` | GET | Bearer | User's predictions for an over |
| `GET /api/matches/:id/leaderboard` | GET | Bearer | Prediction leaderboard |
| `POST /api/matches/:id/chat` | POST | Bearer (FAN) | `{text}` - rate limited, AI moderated |
| `POST /api/matches/:id/ask` | POST | Bearer | `{question}` → `{answer}` |
| `POST /api/matches/:id/simulate` | POST | Bearer (ADMIN) | Trigger ball simulation |
| `POST /api/matches/:id/innings-summary` | POST | Bearer | AI-generated innings summary (G2) |

## Core Features

### M1 - Auth & Roles
- JWT-based auth with password hashing (BCrypt)
- FAN and ADMIN roles enforced server-side via middleware
- `/simulate` is admin-only

### M2 - Live Feed
- Every ball stored with monotonically increasing `seq`
- Scorecard: runs, wickets, overs (legal balls only), run rate — correct to the ball
- Replay via `GET /balls?since=<seq>`

### M3 - Realtime
- WebSocket fan-out at `/ws` — every ball to every connected fan within 1 second
- Reconnecting clients send `since=<seq>` and receive missed balls in order before live ones
- Native `ws` library for WebSocket server

### M4 - Predictions
- Fans predict run bucket (0-5, 6-10, 11+) before each over
- Locked when the over starts (server-enforced via `lockedOvers`)
- One prediction per fan per over (MongoDB unique index)
- Buckets are total over runs, including extras; scored after the over: 10 for the exact range, 3 for an adjacent range, 0 otherwise
- Live leaderboard

### M5 - Fan Chat
- Real-time chat per match via WebSocket broadcast
- Rate limit: 5 messages per 10 seconds per user (in-memory tracker)
- AI moderation via NVIDIA NIM — abuse blocked with HTTP 422/429

### M6 - AI Features
- **Ball commentary:** One line per ball, generated asynchronously (non-blocking) from ball data only
- **Ask the match:** Grounded Q&A using actual stored data; refuses to answer if data is insufficient
- **Moderation:** AI classifies chat messages as ABUSE or CLEAN
- Provider: NVIDIA NIM (configurable model)

### M7 - Product Quality
- Mobile-first responsive UI (Tailwind CSS)
- Loading, empty, and error states
- Keyboard navigation and ARIA-friendly components

### G2 - Innings Summary
- AI-generated 3-bullet highlight summary when an innings ends
- Endpoint: `POST /api/matches/:id/innings-summary`

## Ball Simulator

The generated demo simulator is opt-in with `LIVE_DATA_PROVIDER=simulator`.
Normal startup uses the configured live data provider and does not generate
synthetic balls.

## Testing

```bash
cd backend
npm test
```

Uses Jest + Supertest + mongodb-memory-server for integration tests.

### Recent Fixes
- **Pub/sub test mode**: Redis clients initialized only in non-test mode, preventing `pubClient`/`subClient` undefined errors
- **Rate limiter distributed test**: Added `BUS.clients = []; BUS.store = new Map();` in `beforeAll()` for instance isolation across `jest.resetModules()` calls
- **Test teardown**: `pubsub.close()` and `rateLimiter.close()` cleanly disconnect all Redis clients; `--forceExit` may no longer be required
- **Conditional Redis init**: Redis clients created only when `NODE_ENV !== 'test'` (pubsub.js lines 15-21)

## Git

Remote: `https://github.com/kundankumar09-v/Krikbuzz.git`

## License

MIT