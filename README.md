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

## Run VoiceSakhi with Docker

VoiceSakhi's Next.js frontend is containerized so hackathon evaluators and organizers can launch the application locally with a single command.

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.
- [Git](https://git-scm.com/) installed.

### Instructions

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Eddipilli-jeevan05/voicesakhi.git
   ```

2. **Navigate into the project directory:**
   ```bash
   cd voicesakhi
   ```

3. **Start the application with a single command:**
   ```bash
   docker compose up --build
   ```

4. **Access the application:**
   Open [http://localhost:3000](http://localhost:3000) in your web browser.

### Managing the Container

- **Stop the application:** Press `Ctrl + C` in your terminal.
- **Stop and remove containers:**
  ```bash
  docker compose down
  ```
- **Rebuild and restart:**
  ```bash
  docker compose up --build
  ```

### Architecture & Hosted Services
The Docker container hosts the production Next.js frontend. The core AI and data layers remain fully hosted external services:
- **Backend API**: Deployed on Render (`https://voicesakhi-backend.onrender.com/api/v1`).
- **Database & Auth**: Hosted on Supabase PostgreSQL with cryptographic JWT verification.
- **Speech AI**: Sarvam AI (Saaras STT & Bulbul TTS) accessed securely through the backend.

### Custom Deployment Configuration (Optional)
If running against an alternative backend deployment, you can configure these public environment variables in `docker-compose.yml` or via a `.env` file:
- `NEXT_PUBLIC_API_URL` — Backend API base URL (defaults to `https://voicesakhi-backend.onrender.com/api/v1`)
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase publishable anonymous key

*(Note: Sensitive credentials such as `SARVAM_API_KEY` and database passwords are never packaged in the frontend Docker image or repository.)*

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
