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

| Issue | Fix | Location |
|-------|-----|----------|
| **Pub/sub test mode** | Redis clients initialized only in non-test mode (`NODE_ENV !== 'test'`), preventing `pubClient`/`subClient` undefined errors | `src/services/pubsub.js` lines 15-21 |
| **Rate limiter distributed test** | Added `BUS.clients = []; BUS.store = new Map();` in `beforeAll()` for instance isolation across `jest.resetModules()` calls | `rateLimiter-distributed.test.js` lines 77-85 |
| **Test teardown** | `pubsub.close()` and `rateLimiter.close()` cleanly disconnect all Redis clients; `--forceExit` may no longer be required | `src/services/pubsub.js`, `src/middleware/rateLimiter.js` |
| **Conditional Redis init** | Redis clients created only when `NODE_ENV !== 'test'` | `src/services/pubsub.js` lines 15-21 |

### Test Infrastructure Details

#### Pub/Sub Tests (`src/test/pubsub.test.js`)
- Test mode exports mock functions preventing `pubClient`/`subClient` undefined errors
- `redisReady` flag checks both `redisClient.status === 'ready'` and `!useMemoryFallback`
- Tests validate clean teardown without `--forceExit` requirement
- Conditional Redis initialization ensures mocks are used only in test environment

#### Distributed Rate Limiting Tests (`src/test/rateLimiter-distributed.test.js`)
- Requires `BUS.clients = []; BUS.store = new Map();` inside `beforeAll()` for instance isolation
- Shared `__KB_RATE_LIMITER_REDIS__` bus persists state across `jest.resetModules()` calls
- Without bus reset, counters from previous test runs leak into subsequent tests
- Fix ensures each test file starts with a clean bus state

### Pub/Sub Lifecycle

1. **App Start**: Check for `REDIS_URL` environment variable
2. **Redis Available**: Initialize `pubClient` and `subClient` with IORedis
3. **No Redis**: Run in memory mode (`useMemoryFallback = true`)
4. **'ready' event**: Set `redisReady` flag when both clients are connected
5. **Message Flow**: `publish()` → Redis Channel → `subscribe()` handlers
6. **Self-filtering**: Messages are dropped if `sourceInstance === INSTANCE_ID`
7. **Teardown**: `close()` disconnects all Redis clients cleanly

### Rate Limiting Algorithm

#### Redis ZSET Mode (Preferred)
- Uses Redis ZSET (`rate:chat:{userId}`) with scores as timestamps
- `ZREMRANGEBYSCORE` removes expired entries before counting
- `ZCARD` counts remaining messages in window
- `ZADD` adds new timestamp for current message
- `EXPIRE` sets TTL on the key

#### Memory Fallback Mode
- In-memory tracker when Redis unavailable
- Rate limit: 5 messages per 10 seconds per user
- Used for chat messages and WebSocket broadcast
- Falls back gracefully when Redis connection fails

### API Contract - Key Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `GET /api/health` | GET | Public | Health check → `{ "status": "ok" }` |
| `POST /api/matches/:id/chat` | POST | Bearer (FAN) | `{text}` - rate limited, AI moderated |
| `WS /ws?matchId=<id>&since=<seq>&token=<jwt>` | WS | Token in query | Real-time ball feed with replay |
| `POST /api/matches/:id/predictions` | POST | Bearer (FAN) | `{innings, over, bucket}` |
| `GET /api/matches/:id/predictions?innings=&over=` | GET | Bearer | User's predictions for an over |

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `REDIS_URL` | Yes (for pub/sub) | `redis://localhost:6379` | Redis connection string |
| `NODE_ENV` | Yes | `development` | `test` mode enables mock clients |
| `INSTANCE_ID` | Yes (multi-instance) | auto-generated | Unique identifier per instance |
| `JWT_SECRET` | Yes | - | JWT token signing key (min 32 chars) |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/krikbuzz` | MongoDB connection string |
| `NVIDIA_API_KEY` | Yes (for AI features) | - | NVIDIA NIM API key |
| `LIVE_DATA_PROVIDER` | No | `sportmonks` | `simulator` for demo data |

### Deployment Checklist

- [ ] Redis running and `REDIS_URL` configured
- [ ] `NODE_ENV=production` for production deployments
- [ ] `INSTANCE_ID` set for each application instance
- [ ] `--forceExit` may no longer required due to clean teardown fixes
- [ ] Rate limiter bus reset in `beforeAll()` for test suites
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