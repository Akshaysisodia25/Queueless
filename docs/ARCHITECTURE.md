# System Architecture — QueueLess AI

## 1. Conventional Chatbot vs. Action-Taking AI Agent

| Dimension | Conventional Chatbot | QueueLess AI (Agentic System) |
| :--- | :--- | :--- |
| **Execution Model** | Single-turn prompt -> text completion | Bounded multi-step LLM tool-calling loop with persistent state |
| **Data Grounding** | Static prompt text or hallucinated answers | Live PostgreSQL queries, Google Places API, and queue telemetry |
| **Side Effects** | None (cannot book, monitor, or reschedule) | Executes transactional DB bookings, queue tokens, and notifications |
| **Safety Controls** | Prompt-only instructions | Server-side Zod validation, RBAC, ownership checks, and HITL expiring approvals |
| **Autonomy** | Reactive only when user types | Proactive background queue monitoring, delay detection, and constrained rescheduling |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
  User["User / Provider Admin Browser (React + Vite + Tailwind)"]
  Socket["Socket.IO Real-Time Client"]
  API["Express.js REST API + Auth & Security Middleware"]
  WS["Socket.IO Authenticated Hub"]
  Orch["Central AI Orchestrator (Bounded LLM Loop)"]
  Tools["Typed Tool Registry (17 Zod-Validated Tools)"]

  subgraph Agents ["Specialized AI Agents"]
    A1["Service Discovery Agent"]
    A2["Availability Agent"]
    A3["Booking Agent"]
    A4["Queue Monitoring Agent"]
    A5["Notification & Rescheduling Agent"]
  end

  subgraph Adapters ["Provider Adapters"]
    Demo["DemoProviderAdapter (PostgreSQL Bengaluru Seed)"]
    Live["GooglePlacesLiveAdapter (Google Maps Places API)"]
  end

  DB[("PostgreSQL + Prisma ORM")]
  Jobs["Background Monitor & n8n Workflows"]
  Channels["In-App / Telegram Bot / SMTP Email"]

  User -->|"HTTPS REST"| API
  User <-->|"Authenticated WebSocket"| Socket
  Socket <--> WS
  API --> Orch
  Orch <--> Tools
  Tools --> A1 & A2 & A3 & A4 & A5
  A1 & A2 & A3 --> Adapters
  Adapters --> DB
  A4 & A5 --> DB
  A4 & A5 --> WS
  A5 --> Channels
  Jobs -->|"x-internal-secret"| API
```

---

## 3. Deployment Architecture (Free-Tier / Standard Cloud Ready)

- **Frontend (Vercel):** Static Vite production bundle (`frontend/dist`) with SPA rewrite rules in `frontend/vercel.json`. Configure `VITE_API_URL` and `VITE_SOCKET_URL` pointing to the backend origin.
- **Backend (Render / Railway / Fly.io / VPS):** Long-running Node.js 20+ server (`npm run build && npm run start`) supporting persistent WebSockets (Socket.IO) and background monitoring intervals.
- **PostgreSQL:** Managed PostgreSQL (Neon, Supabase, RDS, or Docker Postgres) using `DATABASE_URL` and `DIRECT_URL`.
- **n8n Automation:** Self-hosted via Docker Compose (`docker compose up -d n8n`) or n8n Cloud pointing to `POST /api/internal/*` secured by `INTERNAL_AUTOMATION_SECRET`.

---

## 4. Known Limitations & Future Scope

- **External Partner Booking APIs:** Real-world hospitals and government portals rarely offer open public booking APIs. In Live Mode, Google Places results are explicitly flagged `supportsBooking: false` until partner APIs are onboarded (`ProviderIntegration`).
- **Medical Disclaimer:** Healthcare scheduling avoids medical triage or diagnosis by design.
- **Future Scope:** Multi-language voice assistant support, HL7/FHIR clinic integrations, and ML-based historical service-time forecasting.
