# Hivorr — Agent Entry Point

The Hivorr AI development directive lives at **[`documents/Context/AGENTS.md`](documents/Context/AGENTS.md)**.

Read it before changing anything, together with:

- [`documents/Context/VISION.md`](documents/Context/VISION.md) — approved product vision
- [`documents/Context/ARCHITECTURE.md`](documents/Context/ARCHITECTURE.md) — approved technical architecture
- [`documents/Context/VISUAL-IDENTITY.md`](documents/Context/VISUAL-IDENTITY.md) — visual identity and design-system reference
- [`documents/Context/Unified-Account-and-Activity-Permission-Matrix.md`](documents/Context/Unified-Account-and-Activity-Permission-Matrix.md) — approved account and permission model
- [`documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`](documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md) — approved database, migration, grant, RLS, and Supabase Data API governance
- [`documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`](documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md) — engineering, security, quality, and audit-readiness standards
- [`documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md`](documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md) — AfriNova-wide OWASP application security baseline, applied through the engineering standards
- [`documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`](documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md) — mandatory sequential task execution, independent specialist review, remediation, second review and founder approval protocol (v1.1 four-specialist integration approved 25 December 2026)
- [`documents/Task-Implementation/TASK_TEMPLATE.md`](documents/Task-Implementation/TASK_TEMPLATE.md), [`EXECUTION_RECORD_TEMPLATE.md`](documents/Task-Implementation/EXECUTION_RECORD_TEMPLATE.md) and [`PHASE_EXECUTION_TRACKER_TEMPLATE.md`](documents/Task-Implementation/PHASE_EXECUTION_TRACKER_TEMPLATE.md) — task documentation templates (v1.1 approved 25 December 2026)
- `src/app/App.tsx` — the prototype, which is the visual authority

This file is deliberately only a pointer, so agent tooling still discovers the directive from the
project root. Do not duplicate the directive here — edit `documents/Context/AGENTS.md` instead.
