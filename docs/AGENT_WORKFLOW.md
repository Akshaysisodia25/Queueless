# Multi-Agent Orchestration & Workflows

## 1. Bounded Orchestrator Execution Loop

```mermaid
flowchart TD
  Start["1. Receive User Message + Location"] --> Load["2. Load Conversation History & UserPreference"]
  Load --> Run["3. Create AgentRun (RUNNING) & Send Tools to LLM"]
  Run --> CheckCalls{"4. LLM Returned Tool Calls?"}
  CheckCalls -- "No" --> ClarifyOrReply["Return Final Reply / Clarification"]
  CheckCalls -- "Yes" --> Validate["5. Zod Validate Tool Args & Check Auth"]
  Validate --> Exec["6. Execute Backend Agent Tool (with Timeout)"]
  Exec --> Persist["7. Persist AgentToolCall & Emit Socket Event"]
  Persist --> IterCheck{"8. Iteration < MAX_ITERATIONS (8)?"}
  IterCheck -- "Yes" --> Run
  IterCheck -- "No" --> Limit["Stop & Return ITERATION_LIMIT_REACHED"]
```

---

## 2. Appointment Booking & Human-in-the-Loop Sequence

```mermaid
sequenceDiagram
  actor User
  participant UI as React Assistant UI
  participant Orch as Central Orchestrator
  participant Disc as ServiceDiscoveryAgent
  participant Avail as AvailabilityAgent
  participant Book as BookingAgent
  participant DB as PostgreSQL

  User->>UI: "I need a dermatologist today in Bengaluru..."
  UI->>Orch: POST /api/agent/chat
  Orch->>Disc: search / resolve coordinates
  Disc->>DB: Query active clinics & services
  Orch->>Avail: compare_appointment_options
  Avail->>DB: Fetch open slots & queue wait estimates
  Avail-->>Orch: Ranked clinics + score explanations
  Orch-->>UI: Comparison cards + recommendation

  User->>UI: Clicks "Select & Request Confirmation"
  UI->>Book: POST /api/agent/approvals
  Book->>DB: Insert PENDING ApprovalRequest (15m TTL)
  Book-->>UI: Approval card with Approve / Reject buttons

  User->>UI: Clicks "Approve & Execute"
  UI->>Book: POST /api/agent/approvals/:id/approve
  Book->>DB: Transaction (Lock Slot FOR UPDATE, Create Appointment & QueueEntry, Consume Approval)
  Book-->>UI: Booking Reference (QL-...) & Queue Token (QL-...)
```

---

## 3. Human Approval State Machine

```mermaid
stateDiagram-v2
  [*] --> PENDING: request_booking_confirmation()
  PENDING --> APPROVED: User clicks Approve (valid & unexpired)
  APPROVED --> CONSUMED: Transaction succeeds
  PENDING --> REJECTED: User clicks Reject
  PENDING --> EXPIRED: Current time > expiresAt
  CONSUMED --> [*]: Re-use rejected (409 Conflict)
```

---

## 4. Delay Detection & Safe Rescheduling Sequence

```mermaid
sequenceDiagram
  participant Admin as Provider Admin
  participant QueueSvc as QueueService
  participant Resched as ReschedulingService
  participant DB as PostgreSQL
  participant Notif as NotificationService
  participant Socket as Socket.IO Hub

  Admin->>QueueSvc: POST /api/admin/queues/:id/simulate-delay
  QueueSvc->>DB: Update delayMinutes, recalculate QueueEntries
  QueueSvc->>Socket: Emit queue.updated
  QueueSvc->>Resched: handleSignificantQueueDelay()
  Resched->>DB: Find alternative slots with shorter wait
  Resched->>Notif: Send Delay Alert (deduplicated)
  alt autoRescheduleEnabled == true AND all constraints pass
    Resched->>DB: Lock new slot & create replacement BEFORE marking old RESCHEDULED
    Resched->>Notif: Send Auto-Rescheduled Confirmation
  else autoRescheduleEnabled == false OR outside constraints
    Resched->>DB: Create PENDING RESCHEDULE_APPOINTMENT ApprovalRequest
    Resched->>Notif: Request fresh user confirmation
  end
```
