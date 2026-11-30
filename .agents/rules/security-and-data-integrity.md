---
trigger: model_decision
description: Apply when implementing or reviewing authentication, beneficiary data, database operations, voice records, API security, persistence, or deployment secrets.
---

# VoiceSakhi Security and Data Integrity

1. Enforce authentication and authorization on protected backend operations.
2. Scope household, visit, and follow-up queries to the authenticated worker.
3. Never expose API keys, service-role credentials, or secrets in frontend code or committed files.
4. Keep sensitive credentials in server-side environment variables.
5. Validate and sanitize user input before processing or persistence.
6. Never allow an LLM to directly execute arbitrary database queries or select unrestricted backend operations.
7. Use allowlisted intents and validated server-side operations.
8. Require explicit worker confirmation before creating or modifying records.
9. Never report a write as successful until persistence has been confirmed.
10. Handle ambiguous household identity, dates, and requested operations through clarification.
11. Avoid logging beneficiary personal information, raw sensitive speech, or credentials unnecessarily.
12. Use synthetic data in public demos and screenshots.
13. Do not introduce medical diagnosis, prescriptions, or clinical recommendations.
14. Report security limitations honestly. Never claim compliance or security certification without evidence.
