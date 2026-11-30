---
trigger: always_on
description: Enforces VoiceSakhi's approved product scope, workflows, and exclusions.
---

# VoiceSakhi Product Boundaries

## Product
VoiceSakhi is a voice-first fieldwork documentation and follow-up assistant for ASHA workers.

## Exactly four capabilities
1. Voice input in Telugu, English, and mixed Telugu-English.
2. Structured documentation generated from speech.
3. Retrieval of existing household and visit information through voice.
4. Follow-up creation, viewing, updating, and completion tracking.

## Required workflows
- Create/update: capture speech, transcribe, extract intent and fields, resolve the relevant household, present a reviewable draft, obtain explicit confirmation, persist, and verify the saved result.
- Retrieve: capture a spoken question, identify intent, query authenticated user's actual records, and present the result.
- Follow-ups must integrate with these workflows.

## Non-negotiable boundaries
- Do not invent product capabilities, user requirements, beneficiary details, or official reporting fields.
- Do not add diagnosis, prescriptions, clinical decision-making, chatbot features, predictive analytics, gamification, social features, or government integrations.
- Do not add features outside the approved specification without explicit user approval.
- If a requirement is unclear, ask the primary agent instead of guessing.
- Use synthetic beneficiary data in public demonstrations.
