# VYONEX – Monitoring, Logging & Alerting Architecture

## 1. Structured Application Logging & Correlation IDs
- **Correlation IDs**: Every inbound request receives/echoes `X-Request-Id` via [requestContext.ts](file:///c:/VYONEX/apps/backend/src/common/middleware/requestContext.ts).
- **Structured JSON Logs**: [logger.ts](file:///c:/VYONEX/apps/backend/src/config/logger.ts) emits `{ timestamp, level, service, environment, message, meta }` with automatic recursive redaction (`[REDACTED]`) for passwords, JWTs, API keys, secrets, CVV/PANs, and connection strings.
- **Health & Readiness Endpoints**:
  - `GET /api/v1/health`: Liveness + MongoDB status + process uptime (`200 ok` / `503 degraded`).
  - `GET /api/v1/readyz`: Readiness gate for load balancers/deploy scripts (`ready: true/false`, `instanceId`).
  - `GET /api/v1/admin/operations/health`: Authenticated Super Admin snapshot covering DB state, process memory (`rss`, `heapUsed`), `monitoringService` request/5xx/auth-failure/payment-failure counters, worker heartbeats (`workerHeartbeats`), and translation queue counts (`QUEUED` / `FAILED`).

---

## 2. Error Tracking & Configurable Alerting ([monitoring.ts](file:///c:/VYONEX/apps/backend/src/config/monitoring.ts))
- **Unhandled 5xx Errors**: Forwarded non-blockingly to Sentry store API when `SENTRY_DSN` is configured.
- **Authentication Burst Alert**: Triggers structured security warning + optional webhook (`ALERT_WEBHOOK_URL`) when auth failures cross burst threshold (>=20 in 15 min window).
- **Payment & Webhook Alerts**: Tracks recurring payment failures and rejects malformed Razorpay signatures with audit-ready warnings.

---

## 3. Recommended AWS CloudWatch Alarms (Configure in AWS Console)

| Alarm | Metric / Source | Threshold | Action |
| --- | --- | --- | --- |
| **API Down** | Route53 / ALB Healthcheck or `GET /api/v1/readyz != 200` | 2 consecutive 1-min failures | SNS -> PagerDuty/Slack |
| **High 5xx Rate** | CloudWatch Logs metric filter on `"level":"error"` | > 10 errors in 5 min | SNS -> On-call |
| **High CPU / Memory** | EC2 `CPUUtilization` / CloudWatch Agent `mem_used_percent` | > 80% for 5 min | SNS Alert |
| **Worker Stale Heartbeat** | `GET /admin/operations/health` `lastHeartbeatAt` age | > 5 min stale | Restart `vyonex-worker` / Alert |
| **Disk Usage** | CloudWatch Agent `disk_used_percent` (log/tmp growth) | > 80% | Logrotate + temp cleanup check |
