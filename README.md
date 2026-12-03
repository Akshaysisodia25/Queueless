# QueueLess AI

**Tagline:** *Less Waiting. More Living.*  
**Project Title:** An Agentic AI-Powered Smart Queue Management System

QueueLess AI is a full-stack multi-agent AI platform built to eliminate unpredictable waiting at hospitals, clinics, diagnostic laboratories, banks, government offices, salons, and vehicle service centres.

Unlike a conventional FAQ chatbot that only generates text, QueueLess AI runs a bounded LLM tool-calling orchestrator coordinating five specialized backend agents backed by PostgreSQL, Prisma, Socket.IO, and n8n automation.

---

## Core Architecture

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Recharts, Lucide React, Framer Motion, Socket.IO Client
- **Backend:** Node.js, Express.js, TypeScript, Prisma ORM, PostgreSQL, Socket.IO, Zod, JWT + bcrypt, Helmet
- **AI Orchestration:** OpenAI API (structured function/tool calling) or compatible local Ollama (`llama3.2:latest`)
- **Automation:** n8n workflows + internal scheduler fallback
- **Testing & Evals:** Vitest, Supertest, and a 20-scenario Agent Evaluation Benchmark

---

## Five Specialized AI Agents

1. **Service Discovery Agent** (`backend/src/agents/discovery/`): Extracts service category and coordinates; queries Google Maps Places API (Live Mode) or PostgreSQL demo directory (Demo Mode).
2. **Availability Agent** (`backend/src/agents/availability/`): Retrieves real slots and live queues; applies hard constraints and ranks options deterministically (Wait Time 50%, Distance 25%, Timing 15%, Rating 10%).
3. **Booking Agent** (`backend/src/agents/booking/`): Enforces explicit `ApprovalRequest` verification, PostgreSQL row-level locking (`SELECT ... FOR UPDATE`), idempotency keys, and queue token generation.
4. **Queue Monitoring Agent** (`backend/src/agents/monitoring/`): Calculates explainable wait times (`ceil(ahead / activeCounters) * avgDuration + delay`), handles 0-counter edge cases safely, and emits Socket.IO `queue.updated` events.
5. **Notification & Rescheduling Agent** (`backend/src/agents/notification/`): Dispatches deduplicated in-app, Telegram, and SMTP email notifications; detects delays; finds faster alternatives; and safely secures replacement slots before releasing originals.

---

## Quick Start (macOS / Linux)

### 1. Prerequisites
- Node.js 20+ (tested on Node v26.13.1)
- Docker & Docker Compose (for PostgreSQL 16 and n8n)
- Either an OpenAI API key (`OPENAI_API_KEY`) or local Ollama with a tool-capable model (`ollama pull llama3.2:latest`)

### 2. Environment Setup
```bash
cp .env.example .env
cp .env backend/.env
```
Edit `.env` to configure `OPENAI_API_KEY` (with `LLM_PROVIDER="openai"`) or set `LLM_PROVIDER="ollama"` for local Ollama.

### 3. Install Dependencies & Start Infrastructure
```bash
npm install
docker compose up -d postgres
```

### 4. Database Migration & Bengaluru Demo Seed
```bash
npm run db:migrate --workspace=backend
npm run db:seed
```

### 5. Run Development Servers
```bash
npm run dev
```
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000`

### 6. Demo Accounts (Demo Mode)
| Role | Email | Password |
| :--- | :--- | :--- |
| Regular User | `aarav@queueless.demo` | `DemoUser@123` |
| Provider Admin | `admin.clinic@queueless.demo` | `AdminPass@123` |
| System Admin | `sysadmin@queueless.demo` | `SysAdmin@123` |

---

## Tests & Evaluation

```bash
# Run all automated integration & unit tests (Vitest + Supertest)
npm test

# Run 20-scenario agent evaluation benchmark
npm run eval

# Reset database to clean faculty demonstration state
npm run demo:reset
```

---

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Agent Workflow](docs/AGENT_WORKFLOW.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Reference](docs/API_REFERENCE.md)
- [n8n Setup](docs/N8N_SETUP.md)
- [Security](docs/SECURITY.md)
- [Testing & Evaluation](docs/TESTING.md)
- [Faculty Demo Guide](docs/DEMO_GUIDE.md)
- [Viva Preparation](docs/VIVA_PREPARATION.md)
