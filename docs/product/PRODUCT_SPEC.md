# VoiceSakhi — Product Specification

**Tagline:** Your fieldwork. Your language. Your records.

**Project type:** Voice-first fieldwork documentation and follow-up prototype.

**Primary users:** ASHA workers.

**Languages:** Telugu, English and mixed Telugu-English speech.

**Product principle:** One voice-first workflow that makes fieldwork documentation, retrieval and follow-up management easier.

---

## 1. Problem

Field workers need to record information from household visits, maintain follow-up tasks and retrieve previous visit information.

VoiceSakhi aims to reduce the effort involved in these activities through natural-language voice interaction and automatically structured documentation.

These assumptions must be validated with actual ASHA workers. Do not present unverified pain points as research findings.

## 2. Product Scope

VoiceSakhi has four capabilities:

1. Voice-based creation and updating of field visit records.
2. Automatic generation of structured documentation from speech.
3. Retrieval of existing visit and household information through voice.
4. Follow-up creation, tracking, updating and completion.

These capabilities must work together in one coherent application.

## 3. Primary Workflow A — Create or Update Records

1. An authenticated worker opens the voice assistant.
2. The worker records a natural-language voice message.
3. The application transcribes the recording.
4. The system identifies the requested operation and extracts structured information.
5. The backend validates the extracted information and resolves the relevant household or beneficiary.
6. The application displays the transcript and proposed structured record.
7. The worker can correct the information.
8. The worker explicitly confirms the operation.
9. The backend saves the visit or updates the existing record.
10. If a follow-up is requested, the system creates or updates the corresponding task.
11. The application displays the saved result and provides a spoken confirmation where available.

Never persist an unconfirmed AI-generated write.

## 4. Primary Workflow B — Retrieve Existing Information

1. The worker asks a question through voice.
2. The system transcribes the request.
3. The system identifies the retrieval intent.
4. The backend queries actual stored records belonging to the authenticated worker.
5. The application displays the retrieved information.
6. The application provides a concise spoken response where available.

Examples:

- Show my visits this week.
- What follow-ups are due next week?
- Show the previous visits for a particular household.
- Which follow-up tasks are pending?

Never invent records or return fabricated retrieval results.

## 5. Follow-up Tracking

Follow-up tasks are associated with the relevant household, beneficiary or visit where applicable.

A task should support:

- Description
- Due date
- Status
- Related record
- Completion or rescheduling

The application must make pending and completed tasks easy to distinguish.

## 6. Automatic Documentation

Voice input should produce structured, reviewable documentation.

The structure should be finalized after validating actual ASHA-worker documentation needs.

Do not invent mandatory clinical fields or claim compatibility with official government reporting formats without evidence.

The original transcript must remain available for review during the confirmation process.

## 7. Product Safety and Data Integrity

- Require authentication.
- Scope all records to the authenticated worker.
- Validate all AI-generated structured output.
- Ask clarification when household identity, date or requested operation is ambiguous.
- Require explicit confirmation before creating or modifying records.
- Do not invent missing information.
- Use synthetic data for public demonstrations.
- Do not provide diagnosis, prescriptions or clinical decisions.
- Never report successful persistence unless the database operation actually succeeds.
- Keep all third-party API credentials on the backend.

## 8. Out of Scope

Do not build:

- Medical diagnosis or treatment recommendations.
- Prescription generation.
- Hospital management.
- A general-purpose healthcare chatbot.
- Government portal integrations.
- Unverified official reporting automation.
- Complex analytics or predictive dashboards.
- Unnecessary gamification or social features.
- Microservices or infrastructure unrelated to the prototype.

## 9. Frontend Requirements

The interface must be:

- Voice-first.
- Professional and visually distinctive.
- Responsive, especially on mobile.
- Easy to operate with minimal interaction.
- Readable in Telugu and English.
- Accessible with clear interaction states.
- Consistent across dashboard, recording, review, retrieval and follow-up screens.

Avoid generic AI-generated dashboard aesthetics, gratuitous gradients, decorative effects and unnecessary animation.

Use the Unslop skill when designing or reviewing the interface.

## 10. Architecture Constraints

Provisional architecture:

- Frontend: Next.js, React and TypeScript.
- Backend: Node.js, Express and TypeScript.
- Database: PostgreSQL.
- ORM: Prisma.
- Authentication: Supabase Auth, subject to implementation verification.
- Voice services: Sarvam speech-to-text, language understanding and text-to-speech, subject to API capability verification.
- Frontend and backend are independently deployable.
- The backend owns business logic, validation and database access.

Do not introduce additional infrastructure without a demonstrated need and approval.

## 11. Definition of Success

The prototype is successful only when these demonstrations work end to end:

**Demonstration A — Documentation**
- Record a Telugu or mixed-language field visit.
- Obtain a usable transcript.
- Generate structured documentation.
- Review and correct the extracted information.
- Confirm and save it.
- Verify the saved record in the database.
- Create and track a follow-up where requested.

**Demonstration B — Retrieval**
- Ask a natural-language question through voice.
- Retrieve actual stored records.
- Display the correct information.
- Provide an accurate response.
- Verify that records belonging to another worker cannot be accessed.

**Demonstration C — Follow-up**
- Retrieve pending tasks.
- Update or complete a task.
- Verify the persisted change.

No fake responses, hardcoded success states or simulated database operations.

## 12. Engineering Rule

Every agent, skill and implementation task must follow this document.

Before implementing anything, agents must identify:
- The workflow being implemented.
- Its exact acceptance criteria.
- Relevant API and database dependencies.
- Security and failure cases.
- What is explicitly outside scope.

If a requirement is unclear, ask for clarification instead of inventing a product decision.

**The goal is not feature quantity. The goal is a reliable, polished and demonstrable end-to-end product.**