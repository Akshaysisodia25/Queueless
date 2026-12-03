# Faculty Demonstration Guide — QueueLess AI

## Before the Demo
Reset the Bengaluru synthetic database to a clean baseline:
```bash
npm run demo:reset
```
Ensure backend (`http://localhost:4000`) and frontend (`http://localhost:5173`) are running (`npm run dev`).

---

## Part 1: Natural-Language Discovery, Comparison & Confirmed Booking

1. Open `http://localhost:5173` and click **Try Demo Account** (or navigate to `/login`).
2. Click **Fill Demo User** (`aarav@queueless.demo` / `DemoUser@123`) and click **Sign in**.
3. On the **AI Assistant** page (`/assistant`), enter:
   > *"I need to visit a dermatologist today in Bengaluru. I don't want to wait for hours."*
4. Observe the **Agent Activity** panel on the right updating in real time:
   - Central Orchestrator invokes `AvailabilityAgent -> compare_appointment_options()`.
   - Three Bengaluru dermatology clinics are compared (`Bengaluru Skin & Dermatology Centre`, `Koramangala Multi-Specialty Clinic`, `Jayanagar Care & Skin Hospital`) with real wait times, distances, and scores.
5. Click **Select & Request Confirmation** on the top recommended clinic (`Bengaluru Skin & Dermatology Centre`).
6. Observe the **Human-in-the-Loop Confirmation Required** card (explaining that no booking executes without explicit approval).
7. Click **Approve & Execute**.
8. Observe the **Confirmed Appointment** card showing a unique Booking Reference (`QL-...`) and Queue Token (`QL-...`).
9. Click **Open Live Queue Tracker →** to view live queue position, customers ahead, active counters, and estimated wait time.

---

## Part 2: Delay Simulation, Real-Time Alert & Safe Rescheduling

1. Open a second browser window (or Incognito window) and sign in at `/login` using **Fill Provider Admin** (`admin.clinic@queueless.demo` / `AdminPass@123`).
2. Navigate to **Provider Admin** (`/admin`), select `Bengaluru Skin & Dermatology Centre (Demo)` (the clinic you just booked).
3. Under **Simulate Delay**, enter `30` minutes and click **Trigger Delay & Notify**.
4. Switch back to Aarav's **Live Queue Tracker** tab:
   - Without refreshing, Socket.IO pushes the updated wait estimate and delay alert banner.
   - Alternative clinics with shorter waits appear below.
5. Click **Switch** on a faster alternative slot (or inspect **Dashboard → Notifications** to see the delay notification and reschedule recommendation).
6. Open **Agent Activity** (`/agent-activity`) to show faculty the persisted `AgentRun`, `AgentToolCall` inputs/outputs, durations, and `ApprovalRequest` checkpoints.
