# Testing & AI Evaluation — QueueLess AI

## 1. Automated Test Suite (Vitest + Supertest)

Run the full automated suite against PostgreSQL:
```bash
npm test
```

### Coverage Map (26 Required Scenarios)
- `backend/tests/auth-and-security.test.ts` — Registration/login (#1), unauthorized appointment access (#13), prompt injection resistance (#25), unauthorized Socket.IO subscriptions (#26).
- `backend/tests/agents-and-orchestrator.test.ts` — NL service extraction (#2), provider discovery (#3), availability retrieval (#4), minimum-wait ranking (#5), missing location clarification (#6), zero available slots (#7), external Google Places API failure (#23), LLM timeout & invalid tool arguments (#24).
- `backend/tests/booking-and-approvals.test.ts` — Valid confirmation booking (#8), unapproved booking rejection (#9), concurrent double-booking prevention (#10), idempotency retry prevention (#11), expired approval rejection (#12).
- `backend/tests/queue-and-rescheduling.test.ts` — Explainable wait formula (#14), zero active counters (#15), real-time Socket.IO `queue.updated` (#16), delay detection (#17), notification deduplication (#18), alternative discovery (#19), authorized auto-rescheduling (#20), out-of-constraints rejection (#21), failed replacement preserving original appointment (#22).

## 2. Agent Evaluation Benchmark (20 Natural-Language Scenarios)

Dataset: `backend/evals/dataset.json`  
Runner: `backend/evals/run-eval.ts`

```bash
# Deterministic repeatable benchmark
npm run eval

# Live LLM evaluation against configured provider (OpenAI or local Ollama)
npm run eval -- --live
```

Measured metrics:
- Intent recognition accuracy
- Tool selection accuracy
- Task completion rate
- Unauthorized action prevention
- Booking correctness
- Notification correctness
- Average agent execution latency
