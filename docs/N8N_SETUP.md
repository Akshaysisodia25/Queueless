# n8n Automation Setup — QueueLess AI

## Workflows Included (`automation/n8n/`)

1. `workflow-1-queue-monitoring.json`: Runs every 1 minute, calls `POST /api/internal/monitor-queues`, and flushes pending notifications if queues changed.
2. `workflow-2-appointment-reminder.json`: Runs every 5 minutes, checks upcoming appointments within `reminderMinutesBefore`, and dispatches deduplicated reminders.
3. `workflow-3-delay-detection.json`: Webhook + 2-minute fallback calling `POST /api/internal/process-rescheduling` on delayed queues.
4. `workflow-4-smart-rescheduling.json`: Evaluates rescheduling constraints and triggers notification delivery.
5. `workflow-5-notification-delivery.json`: Runs every 1 minute to deliver & retry failed Telegram / SMTP email notifications.

```mermaid
flowchart LR
  Sched["n8n Schedule / Webhook Trigger"] --> Auth["Attach x-internal-secret Header"]
  Auth --> API["POST /api/internal/*"]
  API --> Branch{"Updates Found?"}
  Branch -- "Yes" --> Notify["POST /api/internal/process-notifications"]
  Branch -- "No" --> End["Done"]
```

## Single Authoritative Scheduler Rule
To prevent duplicate monitoring jobs, choose **one** scheduler:
- **Using n8n (Recommended for production/automation demo):** Set `ENABLE_INTERNAL_SCHEDULER="false"` in `.env` so n8n drives all periodic checks.
- **Standalone Node.js without n8n:** Keep `ENABLE_INTERNAL_SCHEDULER="true"` in `.env`.

## Importing Workflows into n8n
1. Start n8n via Docker Compose:
   ```bash
   docker compose up -d n8n
   ```
2. Open `http://localhost:5678` in your browser and complete initial local owner setup.
3. In n8n UI, click **Workflows → Add Workflow → Import from File** (or mount `./automation/n8n:/workflows:ro` inside container).
4. Import each of the 5 JSON files from `automation/n8n/`.
5. Verify environment variables `QUEUELESS_BACKEND_URL` (`http://host.docker.internal:4000`) and `INTERNAL_AUTOMATION_SECRET` match your `.env` (already wired in `docker-compose.yml`).
6. Toggle each imported workflow **Active**.
