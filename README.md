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

`npm run dev` starts only the backend; it does not start Redis. Start Docker
Desktop first, then start Redis from the repository root with:

```bash
docker compose up -d redis
```

Starting only Redis does not require the root `.env`; starting the full
container stack requires a root `.env` with a `JWT_SECRET` of at least 32
characters. The backend validates that secret before serving requests.

The backend connects to `redis://localhost:6379` by default and retries if
Redis starts later. Without Redis, single-instance chat and WebSocket traffic
continue in local-memory mode; `/api/health` reports the Redis and rate-limiter
states. To run the full container stack instead, use `docker compose up --build`.
Docker Compose reads its substitutions from the repository-root `.env`, not
`backend/.env`; copy the root `.env.example` and set `JWT_SECRET` and any
provider keys there before starting the full stack.

Live fixtures and ball-by-ball updates use SportMonks Cricket. Set
`SPORTMONKS_API_TOKEN` in `backend/.env`; the backend polls a selected live
fixture every 15 seconds by default. Only fixtures reported as in progress are
selectable, and provider scorecards are shown only when verified score data is
available.

Every backend startup also creates or repairs the persistent `demo` match and
starts its clearly labeled simulator, independently of the live-provider
configuration. The demo is generated data, not a real fixture. If no real live
fixture is available, the match centre shows the demo rather than implying its
scores are provider data. Real provider integration remains optional.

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
- Authenticated WebSocket at `/ws`; reconnect with `since=<seq>` to replay missed balls in order before live events
- Redis Pub/Sub relays live events between instances and suppresses self-published duplicates
- Native `ws` library for WebSocket server

### M4 - Predictions
- Fans predict run bucket (0-5, 6-10, 11+) before each over
- Locked when the over starts (server-enforced via `lockedOvers`)
- One prediction per fan per over (MongoDB unique index)
- Buckets are total over runs, including extras; scored after the over: 10 for the exact range, 3 for an adjacent range, 0 otherwise
- Live leaderboard

### M5 - Fan Chat
- Real-time chat per match via WebSocket broadcast
- Match history reloads on match selection; incoming chat events are scoped to their match
- Rate limit: 5 messages per 10 seconds per user using Redis with an in-memory fallback
- Abuse is rejected with HTTP 422; rate-limit violations return HTTP 429

### M6 - AI Features
- **Ball commentary:** One line per ball, generated asynchronously (non-blocking) from ball data only
- **Ask the match:** Grounded Q&A using actual stored data; refuses to answer if data is insufficient
- **Moderation:** AI classifies chat messages as ABUSE or CLEAN; when unavailable, deterministic checks block explicit abuse without rejecting ordinary or off-topic conversation
- Provider: NVIDIA NIM (configurable model)

### M7 - Product Quality
- Mobile-first responsive UI (Tailwind CSS)
- Loading, empty, and error states
- Keyboard navigation and ARIA-friendly components

### G2 - Innings Summary
- Three deterministic, delivery-grounded highlights when requested
- Endpoint: `POST /api/matches/:id/innings-summary`

## Always-live demo

On normal backend startup, a persistent match with `_id: "demo"` is created or
repaired to `LIVE`, then the simulator starts automatically. It persists an
initial ball and continues to persist and broadcast deliveries at intervals of
no more than three seconds. The match is explicitly marked as simulator data;
provider-backed fixtures remain separate and optional.

## Testing

```bash
cd backend
npm test -- --runInBand
```

Uses Jest + Supertest + mongodb-memory-server for integration tests. Redis
behavior is covered with isolated in-memory test doubles, so backend tests do
not require a shared Redis service.

Frontend Playwright tests are self-contained and mock their API calls:

```bash
cd frontend
npm test
npm run build
```

Playwright runs the E2E suite in Mobile Chrome and Desktop Chrome. Install the
Playwright browsers or set `CHROME_EXECUTABLE_PATH` to a local Chrome binary.

## Scaling limits and 100,000 fans

The current WebSocket design is intended for a modest number of fans per
application instance: each process keeps its connected sockets in memory and
fans out every event locally, while Redis Pub/Sub relays events to other
instances. Fan-out work is proportional to the number of connected sockets on
each receiving instance. Redis Pub/Sub is transient, so MongoDB ball replay is
the recovery path for missed ball events; chat delivery is not a durable queue.

This repository does not include a benchmark proving 100,000 concurrent fans.
That scale requires load testing and likely dedicated WebSocket gateway pools,
bounded per-client send queues/backpressure, Redis channel partitioning or a
durable stream, horizontally scaled Redis, connection-aware load balancing,
and monitoring for event-loop lag and slow clients. Validate the one-second
fan-out target under the intended deployment before making a capacity claim.

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `REDIS_URL` | No (recommended for multi-instance) | `redis://localhost:6379` | Redis Pub/Sub and distributed rate limiting |
| `NODE_ENV` | No | `development` | Runtime environment |
| `INSTANCE_ID` | No (multi-instance) | auto-generated | Unique identifier per instance |
| `JWT_SECRET` | Yes | - | JWT token signing key (min 32 chars) |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/krikbuzz` | MongoDB connection string |
| `NVIDIA_API_KEY` | No | - | Optional NVIDIA NIM key for AI moderation/commentary |
| `LIVE_DATA_PROVIDER` | No | `sportmonks` | Provider for real live fixtures; does not disable the demo simulator |

### Deployment Checklist

- [ ] Redis running and `REDIS_URL` configured
- [ ] `NODE_ENV=production` for production deployments
- [ ] `INSTANCE_ID` set for each application instance
- [ ] Run backend tests with `npm test -- --runInBand`
- [ ] Run frontend tests with `npm test` and build with `npm run build`
- [ ] MongoDB unique indexes for predictions
- [ ] JWT secrets rotate regularly
- [ ] NVIDIA NIM API key validated
- [ ] DNS/Load balancer routes WebSocket connections

### Git Push Commands

To push all changes to the remote repository:

```bash
cd C:\Users\vkund\OneDrive\Desktop\Krikbuzz
git add .
git commit -m "Add architecture diagrams and detailed README documentation with distributed rate limiting, pub/sub lifecycle, and test teardown fixes"
git push origin main
```

## Git

Remote: `https://github.com/kundankumar09-v/Krikbuzz.git`

## License

MIT