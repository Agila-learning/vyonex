# VYONEX – Stage 4 Security and Privacy Model

**Updated:** 2026-12-25

---

## 1. Access Control & Live Membership Enforcement

- **Conversation Access (`assertConversationAccess`):**
  - Verifies active `ConversationMemberModel` membership on every REST endpoint, Socket.IO room join/send/read, and `/api/v1/media/messages/:filename` download.
  - **`PROJECT_GROUP` Sync:** Re-validates live project ownership or active `ProjectCollaboratorModel` record. Removing a collaborator revokes REST, Socket.IO, attachment listing, and signed media download immediately.
  - **CRM `leadId` Sync (`DEF-019`):** Re-validates live business ownership, active `BusinessTeamMemberModel` + `LeadAssignmentModel` (unless `canViewAllLeads`), or customer sender identity—AND enforces business owner subscription entitlement for CRM access. Revoking a team member immediately blocks conversation access, attachment listing, and `/media/messages/...` downloads with HTTP `403`.
- **Two-Way Cross-Business Isolation:**
  - Business A cannot inspect, send to, pin in, or download attachments from Business B's lead-linked conversations, and vice versa.

---

## 2. Attachment Upload & Download Controls

- **Upload Validation (`messaging.routes.ts`, `fileValidation.ts`, `messaging.service.ts`):**
  - Enforces 15 MB per-file Multer limit on `POST /api/v1/messages/conversations/:id/attachments`.
  - Validates MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`, `text/plain`, `text/csv`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`) and inspects binary magic bytes via `verifySafeMediaMagicBytes` to block disguised executables (e.g., `MZ` PE binaries renamed `.pdf`).
  - Only active conversation participants may upload to a conversation.
- **Download Authorization (`media.routes.ts`):**
  - Unsigned requests without a Bearer token or valid signed `?token=...` return HTTP `401`.
  - Tampered/forged `?token=...` signatures return HTTP `401`.
  - Even when carrying a valid Bearer JWT or signed `?token=...`, `authorizeMediaAccess` looks up the non-deleted `MessageModel` containing `attachments.storageKey` and executes `messagingService.assertConversationAccess(convId, callerUserId)`. Any removed collaborator or revoked CRM team member receives HTTP `403`.

---

## 3. Customer Privacy & Admin Governance

- **CRM Secrecy in Chats:** `leadContext` hydrated on `ConversationItem` omits `internalNotes`, `estimatedDealValuePaise`, `actualConvertedValuePaise`, internal team notes, and employee management metadata.
- **Least-Privilege Admin Moderation:**
  - Ordinary users receive HTTP `403` on `/api/v1/admin/messages/*`.
  - `/api/v1/admin/messages/reports/:reportId/context` requires both `ADMIN_AUDIT_VIEW` and `ADMIN_USER_READ` permissions.
  - Every inspection logs an immutable `AdminAuditLogModel` record (`action: 'ADMIN_PRIVILEGED_MESSAGE_ACCESS'`) including the documented `moderationReason` when supplied.
