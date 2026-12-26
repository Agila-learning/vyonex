# VYONEX – Lead Management Workflow

## 1. Lead Generation Sources

Every enquiry records one of eight supported `LEAD_SOURCES` along with optional `sourceEntityId` and `sourceLabel`:
- `BUSINESS_PROFILE` — Submitted from a public business profile.
- `BUSINESS_VIDEO` — Submitted from a business video card (`enquiriesEnabled` toggle supported per video and per business settings).
- `PRODUCT_SERVICE` — Submitted by tapping a specific product/service badge on a business profile.
- `PROJECT_MARKETPLACE` — Submitted from an open project listing in the marketplace.
- `REFERRAL`, `DIRECT_ENQUIRY`, `CAMPAIGN`, `BUSINESS_INTRODUCTION` — Supported via API and discovery integrations.

## 2. Pipeline Status Transitions

Valid lead stages (`LEAD_STATUSES`):
1. `NEW` -> `CONTACTED`, `QUALIFIED`, `PROPOSAL_SENT`, `CONVERTED`, `LOST`, `ON_HOLD`, `SPAM`, `ARCHIVED`
2. `CONTACTED` -> `QUALIFIED`, `PROPOSAL_SENT`, `CONVERTED`, `LOST`, `ON_HOLD`, `SPAM`, `ARCHIVED`
3. `QUALIFIED` -> `CONTACTED`, `PROPOSAL_SENT`, `CONVERTED`, `LOST`, `ON_HOLD`, `SPAM`, `ARCHIVED`
4. `PROPOSAL_SENT` -> `QUALIFIED`, `CONVERTED`, `LOST`, `ON_HOLD`, `SPAM`, `ARCHIVED`
5. `CONVERTED` -> `ARCHIVED` (requires positive integer `actualConvertedValuePaise >= 1`)
6. `LOST` -> `NEW`, `CONTACTED`, `QUALIFIED`, `ON_HOLD`, `ARCHIVED`
7. `ON_HOLD` -> `NEW`, `CONTACTED`, `QUALIFIED`, `PROPOSAL_SENT`, `CONVERTED`, `LOST`, `ARCHIVED`
8. `SPAM` -> `NEW`, `ARCHIVED`
9. `ARCHIVED` -> `NEW`, `CONTACTED`, `QUALIFIED`

Every status change appends an immutable `LeadStatusHistoryModel` entry with `fromStatus`, `toStatus`, `changedByUserId`, `reason`, and timestamp.

## 3. Team Assignment, Follow-Ups & Phase 4 Messaging

- **Assignment (`POST /leads/:id/assign`):** Only business owners or active team members with `canAssignLeads: true` may assign leads to active team members of the same business. Creates a `LeadAssignmentModel` history row and sends an in-app `LEAD_ASSIGNED` notification.
- **Follow-Ups (`POST /leads/:id/activities`, `PATCH /leads/:id/follow-ups/:activityId`):** Logs `PHONE_CALL`, `EMAIL`, `MEETING`, `VIDEO_MEETING`, `WHATSAPP`, or `OTHER`. Uncompleted scheduled follow-ups update `nextFollowUpAt` on the lead; due reminders are dispatched idempotently via `leadService.dispatchDueFollowUpReminders()`.
- **VYONEX Chat (`POST /leads/:id/chat`):** Reuses Phase 4 `messagingService.createOrGetDirectConversation` with optional `leadId` link for registered customers. Guest enquiries without a VYONEX account return `400 CUSTOMER_NOT_REGISTERED` so teams use phone/email instead.
