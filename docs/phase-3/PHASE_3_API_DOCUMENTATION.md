# VYONEX – Phase 3 CRM API Documentation

Base prefix: `/api/v1`

## 1. Public & Customer Enquiry Endpoints (No CRM Subscription Gate)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/leads/enquiries` | Optional JWT + Rate Limited | Submit enquiry from Profile, Video, Product/Service, Project, Referral, Campaign, or Direct |
| `GET` | `/leads/enquiries/mine` | Required (`authenticate`) | Customer view of their submitted enquiries (strict safe projection) |
| `GET` | `/leads/enquiries/reference/:ref` | Optional JWT + Token (`?token=...` or `x-enquiry-token`) | Retrieve single enquiry; requires customer auth OR verified guest lookup token |

## 2. Business CRM Endpoints (Requires `BUSINESS_LEAD_CRM` Entitlement)

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/leads` | Owner or Active Team | Filterable list (`status`, `source`, `priority`, `assignedTo`, `state`, `productOrService`, `followUpOverdue`, `q`, `sort`) |
| `GET` | `/leads/:id` | Owner or Permitted Team | Full lead details + activities + status history + assignments |
| `PATCH` | `/leads/:id` | Owner or Edit Team | Update deal value estimate, customer-visible response, internal notes, follow-up date |
| `PATCH` | `/leads/:id/status` | Owner or Edit Team | Validated stage transition + `LeadStatusHistoryModel` audit |
| `PATCH` | `/leads/:id/priority` | Owner or Edit Team | Set priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) |
| `POST` | `/leads/:id/assign` | Owner or Assign Team | Assign/unassign lead to owner or active team member |
| `POST` | `/leads/:id/activities` | Owner or Edit Team | Log call/meeting/email/WhatsApp follow-up or schedule reminder |
| `PATCH` | `/leads/:id/follow-ups/:activityId` | Owner or Edit Team | Complete or update scheduled follow-up |
| `POST` | `/leads/:id/convert` | Owner or Edit Team | Convert lead with `actualConvertedValuePaise >= 1` (never triggers Phase 2 commission/rewards) |
| `POST` | `/leads/:id/chat` | Owner or Edit Team | Create/get Phase 4 direct conversation linked via `leadId` |
| `POST` | `/leads/:id/report` | Owner or Permitted Team | Report spam/abusive enquiry to Super Admin moderation |
| `GET` | `/leads/analytics/overview` | Owner or Analytics Team | Funnel KPIs, pipeline vs converted revenue, product & state breakdowns |
| `GET` | `/leads/analytics/sources` | Owner or Analytics Team | Per-source lead volume & conversion rate |
| `GET` | `/leads/settings` | Business Owner | Get incoming enquiry settings & duplicate window |
| `PATCH` | `/leads/settings` | Business Owner | Update enquiry availability, duplicate hours, sender caps |
| `GET` | `/leads/team` | Business Owner | List active CRM team members |
| `POST` | `/leads/team` | Business Owner | Add/update team member with granular CRM permissions |
| `DELETE` | `/leads/team/:memberUserId` | Business Owner | Immediately revoke team member access & unassign open leads |

## 3. Super Admin Lead Governance Endpoints (`/admin`)

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/admin/leads/analytics` | `ADMIN_DASHBOARD_VIEW` | Platform-wide aggregated lead KPIs & breakdowns |
| `GET` | `/admin/leads` | `ADMIN_DASHBOARD_VIEW` | Paginated masked lead summaries |
| `GET` | `/admin/leads/:leadId` | `ADMIN_DASHBOARD_VIEW` | Masked single lead summary |
| `POST` | `/admin/leads/:leadId/reveal-contact` | `ADMIN_USER_UPDATE` | Audited unmasked contact reveal (`reason` min 5 chars -> `AdminAuditLog`) |
| `GET` | `/admin/leads/reports` | `ADMIN_SETTINGS_MANAGE` | List spam/abuse lead reports |
| `PATCH` | `/admin/leads/reports/:reportId/resolve` | `ADMIN_SETTINGS_MANAGE` | Resolve spam report & optionally mark lead `SPAM` |
