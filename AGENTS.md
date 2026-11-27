# Repository-wide Agent Instructions

## Project
VoiceSakhi is a voice-first fieldwork documentation and follow-up assistant for ASHA workers.

## Non-negotiable constraints
- Do not invent product requirements, API behavior, database records or successful operations.
- Never expose secrets in source code, frontend bundles, logs, screenshots or commits.
- All records must be scoped to the authenticated worker.
- Writes must be validated and explicitly confirmed by the user before persistence.
- Do not add diagnosis, prescription or clinical-decision functionality.
- Prefer small, testable changes over broad rewrites.
- Read the relevant product and architecture documents before implementation.
- Update implementation status and decision records when project behavior or architecture changes.

## Workflow
1. Inspect the existing code before editing.
2. State the intended change and affected files.
3. Implement only the requested scope.
4. Run relevant checks and report their actual results.
5. Summarize changed files, tests, risks and remaining work.

## Current state
This repository is a folder scaffold only. Do not assume application code or configuration exists yet.
