---
trigger: always_on
description: Defines shared implementation and code quality standards for VoiceSakhi.
---

# VoiceSakhi Engineering Standards

1. Inspect existing files and project structure before changing code.
2. Follow the existing project architecture and dependencies.
3. Use TypeScript consistently in frontend and backend.
4. Keep modules focused, readable, and maintainable.
5. Avoid unnecessary abstractions, dependencies, and frameworks.
6. Do not duplicate business logic across layers.
7. Keep frontend and backend API contracts consistent.
8. Validate request and response data at system boundaries.
9. Implement real loading, empty, success, and error states.
10. Do not use mock responses as substitutes for unfinished production functionality.
11. Never claim tests, builds, deployments, or integrations succeeded unless actually verified.
12. Run relevant checks after implementation and report their actual results.
13. Do not modify another agent's responsibility or shared contracts without coordination.
14. Prefer the smallest complete implementation that satisfies the product specification.
