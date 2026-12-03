# Viva Preparation Q&A — QueueLess AI

**Q1: How is QueueLess AI different from a standard ChatGPT wrapper or static chatbot?**  
A: A conventional chatbot only generates text in a single turn. QueueLess AI runs a bounded multi-step orchestrator (`CentralOrchestrator`) where the LLM dynamically selects from 17 Zod-validated backend tools across 5 specialized agents, inspects real PostgreSQL availability/queue results, pauses for persistent Human-in-the-Loop approvals, and triggers transactional bookings and real-time Socket.IO updates.

**Q2: How do you prevent double booking when two users try to reserve the last slot simultaneously?**  
A: `DemoProviderAdapter.bookSlot` wraps the booking inside `prisma.$transaction` and executes `SELECT ... FROM "AppointmentSlot" WHERE id = ... FOR UPDATE` (PostgreSQL row-level pessimistic lock), checks `bookedCount < capacity`, increments `bookedCount` and `version`, and enforces a `@unique` `idempotencyKey` on `Appointment`.

**Q3: How is waiting time estimated, and what happens if zero counters are active?**  
A: Using `computeEstimatedWaitMinutes`: `ceil(customersAhead / activeCounters) * averageServiceMinutes + delayMinutes`. Completed service records (`serviceStartedAt` to `completedAt`) automatically refine `averageServiceMinutes` once >= 3 completed records exist. If `activeCounters <= 0`, it returns `null` (unavailable) instead of dividing by zero.

**Q4: How do you prevent prompt injection or unauthorized LLM actions?**  
A: The LLM has zero direct DB/shell/network access. All tool arguments are validated with Zod; ownership (`userId`) comes strictly from the verified JWT rather than LLM arguments; retrieved provider strings are sanitized (`sanitizeExternalText`); and `book_appointment` rejects any call lacking a valid, unexpired, user-owned `ApprovalRequest`.

**Q5: How do you ensure rescheduling never leaves a user without an appointment if the new slot fails?**  
A: `rescheduleBooking` acquires the replacement slot lock and creates the replacement `Appointment` and `QueueEntry` *first* inside a single atomic database transaction. Only after securing the replacement does it mark the original appointment `RESCHEDULED` and release the old slot.
