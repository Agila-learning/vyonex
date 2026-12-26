# VYONEX – Firebase Cloud Messaging (FCM) Integration Assessment

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Current Notification Architecture

- [notification.service.ts](file:///C:/VYONEX/apps/backend/src/modules/notifications/notification.service.ts) persists every notification in MongoDB (`NotificationModel`) with deterministic `idempotencyKey` deduplication and Stage 8 `notificationPreferences` filtering, then invokes `pushProvider.sendPush(...)` (currently `NoopPushProvider`).
- `apps/user-mobile` and `apps/admin-mobile` ([app.json](file:///C:/VYONEX/apps/user-mobile/app.json)) currently contain no `expo-notifications` plugin, FCM `google-services.json`, or push device-token registration endpoints.

---

## 2. Integration Design (Preserving MongoDB History)

1. **Device Token Persistence (`DevicePushTokenModel`):**
   - Store `{ userId, token, platform: 'ANDROID' | 'IOS' | 'WEB', appTarget: 'USER_MOBILE' | 'ADMIN_MOBILE' | 'ADMIN_WEB', deviceId, isActive, lastSeenAt, failureCount }`.
   - Expose authenticated `POST /api/v1/notifications/devices` (register/refresh on sign-in and Expo token rotation) and `DELETE /api/v1/notifications/devices/:token` (deregister on `logout` and `logoutAll`).
2. **Client Setup:**
   - **User Mobile & Admin Mobile:** Add `expo-notifications`, Firebase `google-services.json` (Android FCM v1) and Apple APNs key in EAS (with `ITSAppUsesNonExemptEncryption: false`), request runtime OS notification permissions after onboarding/login, and register Expo/native FCM tokens cleanly.
   - **Admin Web:** Add Firebase Web Push service worker (`firebase-messaging-sw.js`) for opted-in Super Admins (`ADMIN_MFA`, payment failure bursts, moderation alerts).
3. **FCM HTTP v1 Server Dispatch:**
   - Replace `NoopPushProvider` with `FcmPushProvider` initialized from `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (service account credentials kept strictly server-side).
   - Fetch active tokens for `recipientId` and respect `notificationPreferences` (already enforced upstream in `notificationService.notify()`).
   - Handle invalid/unregistered FCM error codes (`UNREGISTERED`, `INVALID_ARGUMENT`) by automatically marking `isActive = false` to prevent wasted retries.
4. **Notification Categories & Deep Links:**
   - Include compact non-PII `data` payload: `{ type, entityType, entityId, route }` (e.g., `vyonex://chat/<conversationId>`, `vyonex://lead/<leadId>`, `vyonex://project/<projectId>`, `vyonex-admin://approvals`). Never include full customer phone numbers or private lead notes in OS lock-screen push previews.
5. **Retry & Delivery Status:**
   - Record delivery status (`PENDING | SENT | FAILED | INVALID_TOKEN`) cleanly on a notification dispatch log or retry transient `5xx`/`UNAVAILABLE` FCM responses with bounded exponential backoff (`3` attempts).
