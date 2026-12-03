# Database Schema — QueueLess AI (PostgreSQL + Prisma)

All timestamps are persisted in **UTC** and rendered in the frontend using the user's configured timezone (default `Asia/Kolkata`).

## Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o| UserPreference : has
  User ||--o{ RefreshToken : owns
  User ||--o{ Appointment : books
  User ||--o{ Conversation : starts
  User ||--o{ AgentRun : initiates
  User ||--o{ ApprovalRequest : decides
  User ||--o{ Notification : receives
  User ||--o{ Provider : administers

  Provider ||--o{ Service : offers
  Provider ||--o{ AppointmentSlot : schedules
  Provider ||--o{ Queue : operates
  Provider ||--o{ ProviderIntegration : configures

  Service ||--o{ AppointmentSlot : defines
  Service ||--o{ Queue : tracks

  AppointmentSlot ||--o{ Appointment : fulfills
  Appointment ||--o| QueueEntry : holds
  Queue ||--o{ QueueEntry : contains
  Queue ||--o{ QueueEvent : logs

  Conversation ||--o{ Message : contains
  Conversation ||--o{ AgentRun : triggers
  AgentRun ||--o{ AgentToolCall : executes
  AgentRun ||--o{ ApprovalRequest : requests

  Appointment ||--o{ RescheduleHistory : transitions
```

## Key Data Integrity Controls

- **Double-Booking Prevention:** `AppointmentSlot` uses pessimistic row-level locking (`SELECT ... FOR UPDATE`) inside `prisma.$transaction(...)` combined with `version` optimistic tracking and `bookedCount < capacity` checks.
- **Idempotency:** `Appointment.idempotencyKey` is `@unique`, ensuring retried requests return the original booking rather than duplicating records.
- **Notification Deduplication:** `Notification.deduplicationKey` is `@unique`, preventing duplicate reminders or delay alerts across n8n and internal scheduler runs.
- **Outbox Reliability:** `OutboxEvent` durably logs `appointment.created`, `appointment.cancelled`, and `appointment.rescheduled` domain events inside the same database transaction.
