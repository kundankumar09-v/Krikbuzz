# Krikbuzz Live

A real-time cricket match centre with AI commentary, predictions, fan chat, and "Ask the match" Q&A.

## Architecture

- **Backend:** Spring Boot 3.x, Java 17, MongoDB, Native WebSockets
- **Frontend:** React 18, Vite, Tailwind CSS
- **LLM:** NVIDIA NIM (OpenAI-compatible chat completions)
- **Auth:** JWT Bearer tokens with FAN / ADMIN roles

## Project Structure

```
krikbuzz-live/
├── backend/           # Spring Boot application
├── frontend/          # React + Vite + Tailwind
└── README.md
```

## Prerequisites

- Java 17+
- Node.js 18+
- MongoDB (local or Atlas)
- NVIDIA API key (for LLM features)

## Backend Setup

```bash
cd backend

# Set environment variables
export JWT_SECRET=your-secret-key-min-32-chars
export NVIDIA_API_KEY=your-nvidia-api-key
export SPRING_DATA_MONGODB_URI=mongodb://localhost:27017/krikbuzz

# Build and run
./mvnw spring-boot:run
```

Backend runs on `http://localhost:8080`.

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
| `GET /api/matches/{id}` | GET | Bearer | Get match details |
| `GET /api/matches/{id}/balls?since=<seq>` | GET | Bearer | Balls after seq |
| `GET /api/matches/{id}/scorecard` | GET | Bearer | Current scorecard |
| `WS /ws?matchId=<id>&since=<seq>&token=<jwt>` | WS | Token in query | Real-time ball feed with replay |
| `POST /api/matches/{id}/predictions` | POST | Bearer (FAN) | `{innings, over, bucket}` |
| `GET /api/matches/{id}/predictions?innings=&over=` | GET | Bearer | User's predictions for an over |
| `GET /api/matches/{id}/leaderboard` | GET | Bearer | Prediction leaderboard |
| `POST /api/matches/{id}/chat` | POST | Bearer (FAN) | `{text}` - rate limited, AI moderated |
| `POST /api/matches/{id}/ask` | POST | Bearer | `{question}` → `{answer}` |
| `POST /api/matches/{id}/simulate` | POST | Bearer (ADMIN) | Trigger ball simulation |

## Core Features

### M1 - Auth & Roles
- JWT-based auth with password hashing (BCrypt)
- FAN and ADMIN roles enforced server-side via `@PreAuthorize`
- `/simulate` is admin-only

### M2 - Live Feed
- Every ball stored with monotonically increasing `seq`
- Scorecard: runs, wickets, overs (legal balls only), run rate — correct to the ball
- Replay via `GET /balls?since=<seq>`

### M3 - Realtime
- WebSocket fan-out at `/ws` — every ball to every connected fan
- Reconnecting clients send `since=<seq>` and receive missed balls in order before live ones
- Target: < 1 second delivery

### M4 - Predictions
- Fans predict run bucket (0-5, 6-10, 11+) before each over
- Locked when the over starts (server-enforced)
- One prediction per fan per over (MongoDB unique index)
- Scored after the over: 10 for exact bucket, 3 for adjacent, 0 otherwise
- Live leaderboard

### M5 - Fan Chat
- Real-time chat per match via WebSocket
- Rate limit: 5 messages per 10 seconds per user
- AI moderation via NVIDIA NIM — abuse blocked with HTTP 422

### M6 - AI Features
- **Ball commentary:** One line per ball, generated asynchronously (non-blocking) from ball data only
- **Ask the match:** Grounded Q&A using actual stored data; refuses to answer if data is insufficient
- **Moderation:** AI classifies chat messages as ABUSE or CLEAN
- Provider: NVIDIA NIM (configurable model)

### M7 - Product Quality
- Mobile-first responsive UI
- Loading, empty, and error states
- Keyboard navigation and ARIA support

## Ball Simulator

An always-live demo match (`id: demo`) runs with `@Scheduled` — at least one ball every 3 seconds, looping forever through innings.

## Testing

```bash
cd backend
./mvnw test
```

## License

MIT