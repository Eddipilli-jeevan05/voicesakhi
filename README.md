# VoiceSakhi

**Your fieldwork. Your language. Your records.**

Voice-first fieldwork documentation and follow-up assistant for ASHA workers.

## Prerequisites
- Node.js >= 20.0.0 (tested with v24.22.0)
- npm >= 10.0.0 (tested with 11.6.0)

## Repository layout
- `frontend/` — Next.js, React, TypeScript, Tailwind CSS web application
- `backend/` — Express, TypeScript REST API and orchestration service
- `.agents/` — project agent definitions, skills, rules and tool configuration
- `docs/` — product, architecture and engineering documentation
- `infra/` — container and deployment configuration
- `tests/` — cross-application test assets
- `demo/` — demo recording and editing assets
- `pitch/` — pitch-deck source and exports

## Installation

Install dependencies for both applications:

```bash
# Install backend dependencies
npm install --prefix backend

# Install frontend dependencies
npm install --prefix frontend
```

## Environment Setup

### Backend
Copy the example environment file and adjust if necessary:
```bash
cp backend/.env.example backend/.env
```
Default configuration:
- `PORT=5000`
- `NODE_ENV=development`
- `CORS_ORIGIN=http://localhost:3000`

### Frontend
Copy the example environment file:
```bash
cp frontend/.env.example frontend/.env.local
```
Default configuration:
- `NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1`

## Running the Applications

### Backend
```bash
# Development (with watch mode)
npm run dev --prefix backend

# Build and start production bundle
npm run build --prefix backend
npm run start --prefix backend
```

### Frontend
```bash
# Development
npm run dev --prefix frontend

# Build and start production bundle
npm run build --prefix frontend
npm run start --prefix frontend
```

## Docker Quickstart

Run the containerized frontend with a single command:

```bash
docker compose up --build
```

The application will be available at `http://localhost:3000` and automatically connects to the deployed VoiceSakhi API backend.

## Health-check URL
When the backend is running, verify its health status:
- URL: `http://localhost:5000/api/v1/health`
- Response:
```json
{
  "status": "ok",
  "timestamp": "2026-11-27T18:29:14.860Z",
  "uptime": 2.39,
  "service": "voicesakhi-backend",
  "version": "0.1.0",
  "environment": "development"
}
```

## Status
See [`docs/engineering/IMPLEMENTATION_STATUS.md`](docs/engineering/IMPLEMENTATION_STATUS.md).
