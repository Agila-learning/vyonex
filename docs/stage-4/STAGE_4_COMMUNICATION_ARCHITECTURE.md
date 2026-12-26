# VYONEX – Stage 4 Communication Architecture

**Updated:** 2026-12-25

---

## 1. Unified Architecture Overview

Stage 4 extends the Phase 4 MongoDB + Express + Socket.IO messaging backbone rather than creating separate messaging subsystems:

- **MongoDB Models (`apps/backend/src/modules/messaging/models/`):**
  - `ConversationModel` (`DIRECT` | `PROJECT_GROUP`, optional `leadId`, optional `projectId`).
  - `ConversationMemberModel` (active membership, `isMuted`, `isArchived`, `deletedForMemberAt`, `lastReadAt`).
  - `MessageModel` (text `content`, optional `attachments: MessageAttachment[]`, `isPinned`, `pinnedBy`, `pinnedAt`, `clientMessageId`, `replyToMessageId`, `isDeleted`).
  - `MessageReadReceiptModel`, `MessageReactionModel`, `MessageReportModel`, `UserPresenceModel`.
- **Storage & Signed Local Delivery:**
  - Uploaded attachments persist through the shared `StorageService` abstraction under the `'messages'` folder (`LOCAL_STORAGE_DIR/messages/<filename>` in local mode, S3 key `messages/<filename>` in S3 mode).
  - Attachment metadata (`storageKey`, `url`, `kind`, `mimeType`, `sizeBytes`, `fileName`) is stored on `MessageModel.attachments`, never raw binary bytes in MongoDB.
  - Hydration signs local attachment URLs per authenticated viewer using short-lived HMAC media tokens (`media.routes.ts`).
- **Safe Cross-Module Hydration (`messaging.service.ts`):**
  - **Lead Context (`leadContext`):** Queries `BusinessLeadModel` using safe public/customer fields only (`referenceNumber`, `source`, `status`, `customerName`, `location`, `productOrService`). Confidential internal CRM fields (`internalNotes`, `estimatedDealValuePaise`, `actualConvertedValuePaise`, team discussions) are excluded at projection/DTO level.
  - **Project Context (`projectContext`):** Queries `ProjectModel` and open `ProjectTaskModel` count (`projectId`, `title`, `status`, `progressPercent`, `openTasksCount`).
  - **Pinned Banner (`pinnedMessage`):** Hydrates the latest pinned non-deleted message for a conversation directly into `ConversationItem`.
- **Real-Time Socket.IO Events (`packages/shared-types/src/phase4.ts` & `socket.ts`):**
  - Reuses authenticated Socket.IO handshake (JWT + active user check + `senderId` derived strictly from session).
  - Supports `attachments` payload on `SOCKET_EVENTS.SEND_MESSAGE` with `clientMessageId` idempotency.
  - Emits `SOCKET_EVENTS.MESSAGE_PINNED` with hydrated `MessageItem` to conversation rooms on pin/unpin.
- **Deterministic In-App Notifications:**
  - `sendMessage` computes `idempotencyKey = msg_notif_<messageId>_<recipientId>` and respects recipient mute state (`isMuted`) and active presence/preferences.
  - `POST /api/v1/messages/read-all` resets unread state across all active memberships and updates `MessageReadReceiptModel`.

---

## 2. Client Layer Integration

- **Shared Contracts:** [phase4.ts (shared-types)](file:///C:/VYONEX/packages/shared-types/src/phase4.ts), [phase4.ts (validation)](file:///C:/VYONEX/packages/validation/src/phase4.ts), [api-client](file:///C:/VYONEX/packages/api-client/src/index.ts).
- **User Mobile (`apps/user-mobile`):**
  - [MessagesInboxScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/MessagesInboxScreen.tsx): `Read All` action + conversation badges (`CRM · VX-ENQ-...`, `Project · X%`, `Business DM`).
  - [ChatScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/ChatScreen.tsx): Context header strip, pinned message banner, pin/unpin modal controls, file picker upload (`handlePickAttachment`), pending attachment chips, image/PDF/document message cards, `MESSAGE_PINNED` socket listener.
  - [ConversationInfoScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/ConversationInfoScreen.tsx): Safe `leadContext` card + paginated `Shared Media & Documents` viewer.
- **Super Admin Web & Mobile:**
  - [MessagingGovernancePage.tsx](file:///C:/VYONEX/apps/admin-web/src/pages/MessagingGovernancePage.tsx) & [AdminMessagesScreen.tsx](file:///C:/VYONEX/apps/admin-mobile/src/screens/AdminMessagesScreen.tsx): Displays `leadConversations` count and submits optional moderation reason when inspecting reported conversations.
