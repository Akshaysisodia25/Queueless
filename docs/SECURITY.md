# Security & Privacy Architecture — QueueLess AI

1. **Authentication & Token Hygiene:**
   - Passwords hashed using `bcryptjs`.
   - Short-lived JWT Access Tokens (30m) + rotated Refresh Tokens (7d) stored as SHA-256 hashes in `RefreshToken` with explicit revocation on `/api/auth/logout`.
2. **Authorization & RBAC:**
   - Every REST route and Socket.IO room subscription (`subscribe:appointment`, `subscribe:provider`) validates user ownership or `PROVIDER_ADMIN` assignment (`provider.adminUserId === user.id`) in PostgreSQL.
   - Internal automation routes require constant-time comparison (`crypto.timingSafeEqual`) of `x-internal-secret`.
3. **LLM & Tool Security Boundaries:**
   - The LLM never receives raw SQL, shell, or arbitrary network access.
   - Every tool call passes Zod argument validation and server-side authorization using the authenticated JWT `userId` (never trusting an LLM-supplied userId).
   - Retrieved provider text is sanitized (`sanitizeExternalText`) and treated as untrusted data.
   - Prompt injection patterns are detected and blocked from bypassing `ApprovalRequest` verification.
4. **Human-in-the-Loop Approvals:**
   - Bookings and unapproved reschedules require a persistent `ApprovalRequest` with a 15-minute TTL, atomically transitioned `PENDING -> APPROVED -> CONSUMED` so expired, modified, or reused approvals are rejected.
5. **Medical Safety Policy:**
   - Healthcare queries handle appointment scheduling and wait-time estimation only; the system never diagnoses conditions or prescribes treatment.
6. **HTTP Hardening:**
   - `helmet` security headers, restricted CORS origins (`FRONTEND_URL`), JSON body limit (`1mb`), and rate limiting on `/api` and `/api/auth`.
