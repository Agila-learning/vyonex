# VYONEX – Stage 4 API Documentation

**Base Prefix:** `/api/v1`  
**Authentication:** Bearer JWT (`Authorization: Bearer <token>`)

---

## 1. User Messaging Endpoints (Additive Stage 4)

### `POST /api/v1/messages/read-all`
Marks all active conversations for the authenticated user as read and creates read receipts where applicable.
- **Response `200`:**
  ```json
  {
    "success": true,
    "data": {
      "conversationsCleared": 2,
      "messagesMarkedRead": 5
    }
  }
  ```

### `POST /api/v1/messages/conversations/:id/attachments`
Uploads a validated chat attachment (`multipart/form-data`, field `file`, max 15 MB) using the shared storage service (`messages` folder).
- **Allowed types:** JPEG, PNG, WebP, PDF, TXT, CSV, DOC, DOCX (verified via magic bytes).
- **Auth:** Active conversation participant (with live `PROJECT_GROUP` / `DEF-019` CRM membership checks).
- **Response `201`:** Returns `MessageAttachment` (`kind`, `storageKey`, `url`, `mimeType`, `sizeBytes`, `fileName`).

### `GET /api/v1/messages/conversations/:id/attachments`
Lists paginated attachments shared in a conversation (`Shared Media & Documents`).
- **Query Params:** `page` (default `1`), `limit` (default `20`).
- **Response `200`:** `PaginatedResponse<{ messageId, senderId?, senderName, createdAt, attachment }>`.

### `POST /api/v1/messages/conversations/:id/messages` (Extended)
Now accepts optional `attachments: MessageAttachment[]` (up to 5 items) alongside optional `content` (`content` may be empty when at least 1 attachment is provided). Notification creation uses deterministic `idempotencyKey = msg_notif_<messageId>_<recipientId>`.

### `POST /api/v1/messages/:messageId/pin`
Pins a non-deleted message in a conversation and emits `SOCKET_EVENTS.MESSAGE_PINNED`.
- **Response `200`:** Updated `MessageItem` (`isPinned: true`, `pinnedBy`, `pinnedByName`, `pinnedAt`).

### `DELETE /api/v1/messages/:messageId/pin`
Unpins a pinned message and emits `SOCKET_EVENTS.MESSAGE_PINNED`.
- **Response `200`:** Updated `MessageItem` (`isPinned: false`).

---

## 2. Authorized Media Delivery

### `GET /api/v1/media/messages/:filename`
Serves uploaded chat attachments if and only if:
1. A non-deleted `MessageModel` references `messages/:filename` (`404` otherwise), AND
2. Caller authenticates via Bearer JWT or valid signed `?token=...` (`401` otherwise), AND
3. `messagingService.assertConversationAccess(conversationId, callerUserId)` passes live (`403` if removed/revoked).

---

## 3. Admin Governance Endpoints (Extended)

### `GET /api/v1/admin/messages/analytics`
Requires Admin session + `ADMIN_USER_READ`. Added field: `leadConversations: number`.

### `GET /api/v1/admin/messages/reports/:reportId/context?reason=<text>`
Requires `ADMIN_AUDIT_VIEW` & `ADMIN_USER_READ`. Logs `AdminAuditLogModel` entry (`ADMIN_PRIVILEGED_MESSAGE_ACCESS`) capturing `moderationReason`.
