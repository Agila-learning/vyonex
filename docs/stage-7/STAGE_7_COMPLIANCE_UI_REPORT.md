# VYONEX Stage 7 – Compliance & Operations UI Report (`DEF-006`, `DEF-015`, `DEF-010`, `DEF-011`)

**Date:** 2026-12-25  

---

## 1. API Client & Shared Contract Additions

- Updated [shared-types/src/index.ts](file:///C:/VYONEX/packages/shared-types/src/index.ts) and [shared-types/src/phase2.ts](file:///C:/VYONEX/packages/shared-types/src/phase2.ts) with `PlatformPoliciesSummary`, `PrivacyConsentRecord`, `AccountDeletionResponse`, `AdminMfaSetupResponse`, `AdminOperationsHealthResponse`, `BlockedUserItem`, `ChunkedUploadInitResponse`, `ChunkedUploadChunkResponse`, and non-secret `UserProfile` status fields (`privacyConsentVersion`, `privacyConsentAcceptedAt`, `deletionRequestedAt`, `deletionScheduledAt`, `adminMfaEnabled`).
- Updated [user.types.ts](file:///C:/VYONEX/apps/backend/src/modules/users/user.types.ts) (`toUserProfileDTO`) and [admin.controller.ts](file:///C:/VYONEX/apps/backend/src/modules/admin/admin.controller.ts) (`storage: { driver: env.STORAGE_PROVIDER, status: 'ok' }` in `getOperationsHealth`, strictly excluding credentials/secrets).
- Wired methods into [packages/api-client/src/index.ts](file:///C:/VYONEX/packages/api-client/src/index.ts):
  - `users.getPolicies`, `users.acceptConsent`, `users.exportMyData`, `users.deleteMyAccount`
  - `admin.setupMfa`, `admin.enableMfa`, `admin.disableMfa`, `admin.getOperationsHealth`
  - `social.block`, `social.unblock`, `social.getBlockedUsers`
  - `videos.initChunkUpload`, `videos.uploadChunkPart`, `videos.completeChunkUpload`, `videos.abortChunkUpload`

---

## 2. User Mobile UI

1. **DPDP Privacy, Consent, Data Export, Account Deletion & Blocked Accounts (`DEF-006` & `DEF-010`):**
   - Created [PrivacyComplianceCard.tsx](file:///C:/VYONEX/apps/user-mobile/src/components/PrivacyComplianceCard.tsx) and mounted it in [SettingsScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/SettingsScreen.tsx).
   - Displays current consent version/timestamp, policy & AI/subscription disclosure viewer, "Accept / Re-confirm Consent" CTA, JSON personal data export (compiled counts preview + download/Share), destructive account deletion confirmation modal with status display, and expandable Blocked Accounts list with Unblock action.
2. **Followers/Following Drill-Down Modal & Block CTA (`DEF-015` & `DEF-010`):**
   - Created [FollowListModal.tsx](file:///C:/VYONEX/apps/user-mobile/src/components/FollowListModal.tsx) supporting tab switching (`Followers` / `Following`), pagination, follow toggles, and navigation to `PublicProfile`.
   - Wired into [ProfileScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/ProfileScreen.tsx), [PublicProfileScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/PublicProfileScreen.tsx) (alongside Block/Unblock CTA + confirmation dialog), and [App.tsx](file:///C:/VYONEX/apps/user-mobile/src/App.tsx).
3. **Chunked Video Upload & Trim Controls (`DEF-011`):**
   - Updated [UploadVideoScreen.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx) with optional `Trim Start (sec)` / `Trim End (sec)` fields and chunked 4 MB Web File upload fallback with progress updates and abort-on-error cleanup.

---

## 3. Super Admin Web & Super Admin Mobile UI (`DEF-006`)

1. **Super Admin Web:**
   - [LoginPage.tsx](file:///C:/VYONEX/apps/admin-web/src/pages/LoginPage.tsx) prompts for 6-digit TOTP MFA codes when `ADMIN_MFA_REQUIRED` / `INVALID_MFA_CODE` occurs or when manually toggled.
   - [SettingsPage.tsx](file:///C:/VYONEX/apps/admin-web/src/pages/SettingsPage.tsx) renders Super Admin TOTP MFA status + secret setup/enable/disable flow and the `ADMIN_DASHBOARD_VIEW`-gated Operational Health card (MongoDB status, storage driver, RSS/heap memory, translation queue depth, error telemetry, and worker heartbeats without exposing secrets).
2. **Super Admin Mobile:**
   - Updated [AdminAuthContext.tsx](file:///C:/VYONEX/apps/admin-mobile/src/context/AdminAuthContext.tsx), [AdminLoginScreen.tsx](file:///C:/VYONEX/apps/admin-mobile/src/screens/AdminLoginScreen.tsx), and [AdminAuxScreens.tsx](file:///C:/VYONEX/apps/admin-mobile/src/screens/AdminAuxScreens.tsx) (`AdminSettingsScreen`) with matching TOTP MFA login/management and Operations & Worker Health views.
