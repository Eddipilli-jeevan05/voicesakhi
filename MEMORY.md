# VoiceSakhi Project Memory

## Product direction
- Product: VoiceSakhi
- Tagline: Your fieldwork. Your language. Your records.
- Primary workflow: voice-based creation and retrieval of field visit records.
- Supporting workflow: follow-up management.
- Target users: ASHA workers.
- Languages: Telugu, English and mixed Telugu-English speech.

## Product safety
- Use fictional synthetic data in public demos.
- Do not provide diagnosis, prescriptions or clinical decisions.
- Ask for clarification when a person, date or requested action is ambiguous.
- Require explicit confirmation before writing or changing records.

## Architecture direction (provisional; confirm before implementation)
- Frontend: Next.js + TypeScript
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL, provisionally via Supabase
- ORM: Prisma
- Voice services: Sarvam speech-to-text and text-to-speech, subject to API verification
- Frontend and backend are independently deployable.
- API credentials stay on the backend.

## Deadline
Hackathon work window stated by the user: approximately 72 hours from 27 November 2026 at 9:35 PM IST. Reconfirm the official submission deadline in the organizer dashboard.

## Current state
Only the repository structure is being prepared. No application implementation has started.
