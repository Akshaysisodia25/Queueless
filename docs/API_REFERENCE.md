# API Reference — QueueLess AI

Base URL: `http://localhost:4000/api`  
All protected endpoints require `Authorization: Bearer <accessToken>` (or HttpOnly cookie). Responses follow `{ "success": true, "data": ... }` or `{ "success": false, "error": { "code": "...", "message": "..." } }`.

## Health
- `GET /api/health` — Returns system status, `demoMode`, `llmProvider`, `llmConfigured`, `timezone`.

## Authentication
- `POST /api/auth/register` — `{ name, email, password, preferredLocation? }`
- `POST /api/auth/login` — `{ email, password }`
- `POST /api/auth/refresh` — `{ refreshToken? }` (rotates refresh token)
- `POST /api/auth/logout` — Revokes refresh token
- `GET /api/auth/me` — Returns authenticated user & preferences

## AI Agent & Approvals
- `POST /api/agent/chat` — `{ conversationId?, message, location?: { label?, latitude?, longitude? } }`
- `GET /api/agent/conversations` — List user's conversations
- `GET /api/agent/conversations/:id` — Full messages, agent runs, tool calls, and approval requests
- `GET /api/agent/runs` — List persisted agent runs for current user
- `GET /api/agent/runs/:id` — Single agent run with full tool trace
- `POST /api/agent/approvals` — Create HITL approval request `{ providerId, serviceId, slotId, actionType }`
- `POST /api/agent/approvals/:id/approve` — Validate & atomically execute approved action
- `POST /api/agent/approvals/:id/reject` — Reject pending approval

## Providers
- `GET /api/providers?q=&category=&location=&lat=&lng=&maxDistanceKm=` — Discover providers
- `GET /api/providers/:id` — Provider details
- `GET /api/providers/:id/slots?serviceId=` — Available slots
- `GET /api/providers/:id/queue?serviceId=` — Live queue metrics

## Appointments & Queues
- `GET /api/appointments?status=` — List user's appointments
- `GET /api/appointments/:id` — Appointment details (owner-checked)
- `POST /api/appointments/:id/cancel` — Cancel appointment & release slot
- `GET /api/appointments/:id/alternatives` — Discover faster alternative slots
- `POST /api/appointments/:id/reschedule` — `{ newSlotId, reason?, approvalRequestId? }`
- `GET /api/queue/:appointmentId` — Live queue position, counters, and wait estimate
- `GET /api/queue/:appointmentId/history` — QueueEvent progression history

## Notifications & Preferences
- `GET /api/notifications` — List user notifications
- `PATCH /api/notifications/:id/read` — Mark notification read
- `GET /api/preferences` — Get user preferences & auto-reschedule constraints
- `PATCH /api/preferences` — Update preferences & constraints

## Provider Administration (`PROVIDER_ADMIN` / `SYSTEM_ADMIN`)
- `GET /api/admin/providers` — List providers assigned to admin
- `POST /api/admin/providers` — Create provider & initial queue
- `POST /api/admin/slots` — Create appointment slot
- `PATCH /api/admin/queues/:id` — Update active counters, status, or average service duration
- `POST /api/admin/queues/:id/serve-next` — Advance next waiting token to `SERVING`
- `POST /api/admin/queues/:id/complete-service` — Complete current `SERVING` token & update avg duration
- `POST /api/admin/queues/:id/simulate-delay` — `{ delayMinutes, reason }` (Demo Mode delay trigger)

## Internal Automation (`x-internal-secret` header)
- `POST /api/internal/monitor-queues` — Refresh active queue estimates & generate reminders
- `POST /api/internal/process-notifications` — Deliver & retry pending notifications
- `POST /api/internal/process-rescheduling` — Evaluate delayed queues for auto-rescheduling or approval prompts
