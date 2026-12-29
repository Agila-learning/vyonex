# VYONEX Stage 10 – Defect & Verification Register (Test Cycle 2)

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** Stage 10 Staging Validation / Test Cycle 2  
**Last Updated:** 2026-12-27  
**Master Register Cross-Reference:** [`DEFECT_REGISTER.md`](file:///C:/VYONEX/docs/testing/DEFECT_REGISTER.md) (Stages 1–9 through `DEF-019`)

---

## Stage 10 Resolved Verification Defects (Local Code Fixed & Tested on `vyonex_test`; Pending Staging Release)

| ID | Summary | Status | Evidence |
|---|---|---|---|
| `DEF-S10-01` | Malformed JSON body sent to Express `express.json()` returned `500 INTERNAL_SERVER_ERROR` with parser message instead of `400 BAD_REQUEST` | **FIXED (Local)** | [`errorHandler.ts`](file:///C:/VYONEX/apps/backend/src/common/middleware/errorHandler.ts), [`error-handler.unit.test.ts`](file:///C:/VYONEX/apps/backend/tests/error-handler.unit.test.ts) (`7/7` unit/Express tests passing) |
| `DEF-S10-02` | TC2-11 `SUPER_ADMIN` self-modification gaps (ObjectId case-sensitivity bypass on `updateUser`, missing `PENDING_VERIFICATION` block, self-deletion via `/users/me/delete-account`, inconsistent privilege suspension endpoints, unprotected `SUPER_ADMIN` permission edit) | **FIXED (Local)** | [`admin.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/admin/admin.service.ts), [`privacy.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/privacy.service.ts), [`auth-rbac.integration.test.ts`](file:///C:/VYONEX/apps/backend/tests/auth-rbac.integration.test.ts) (`vyonex_test`) |
| `DEF-S10-03` | TC2-12 empty `{}` and `{ reason }` admin user update payloads succeeded (`200`) and logged no-op `ADMIN_USER_UPDATED` entries | **FIXED (Local)** | [`packages/validation/src/index.ts`](file:///C:/VYONEX/packages/validation/src/index.ts), [`auth-rbac.integration.test.ts`](file:///C:/VYONEX/apps/backend/tests/auth-rbac.integration.test.ts) (`vyonex_test`) |

---

## Open Privacy & Compliance Defects Confirmed During TC2-14 (2026-12-26)

All four defects below were verified on isolated `vyonex_test` in [`tc2-14-deletion-privacy.integration.test.ts`](file:///C:/VYONEX/apps/backend/tests/tc2-14-deletion-privacy.integration.test.ts) (`4/4` tests passed). Application source code remains unmodified pending product/remediation approval.

### `DEF-020` (`DEF-S10-PRIV-01`) — User `location` PII Retained After Scheduled 30-Day Account Anonymization
- **Severity:** `P1` (Privacy / DPDP Compliance)
- **Affected Files:** [`privacy.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/privacy.service.ts#L173-L216) (`privacyService.processDueAccountDeletions`), [`user.model.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/user.model.ts#L120-L127)
- **Observed Behavior:** When `processDueAccountDeletions` runs after `deletionScheduledAt <= now`, it anonymizes `fullName`, `email`, `bio`, `skills`, and `interests`, and `$unset`s `phoneNumber`, `avatarUrl`, `website`, and `businessName` (plus `ProfileModel.operatingAddress`). However, `UserModel.location` (`country`, `state`, `district`, `city`, `pinCode`) is **not** cleared or unset (`anonymizedUser.location.city` and `state` remained `'Bengaluru'` / `'Karnataka'`).
- **Expected Behavior:** Scheduled account anonymization should strip granular user location PII (`state`, `district`, `city`, `pinCode`, or unset `location`).
- **Status:** **Open**

### `DEF-021` (`DEF-S10-PRIV-02`) — Public Profile Endpoint Remains Readable for `BLOCKED` / Pending-Deletion Accounts
- **Severity:** `P1` (Privacy / Access Exposure)
- **Affected Files:** [`profile.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts#L384-L433) (`profileService.getPublicProfile`), [`user.routes.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/user.routes.ts#L21)
- **Observed Behavior:** While `discoverService.discover` excludes `status !== 'ACTIVE'` users, `GET /api/v1/users/:identifier/profile` performs no check on `user.status === 'BLOCKED'`, `deletionRequestedAt`, or `privacyAnonymizedAt`. Direct profile lookups continue returning HTTP `200` with un-anonymized `fullName` during the 30-day grace window and `'Deleted VYONEX User'` after anonymization.
- **Expected Behavior:** Public profile lookups for deletion-requested, `BLOCKED`, or anonymized accounts should return `404 PROFILE_NOT_FOUND` (or `403 USER_BLOCKED`) rather than exposing profile PII.
- **Status:** **Open**

### `DEF-022` (`DEF-S10-PRIV-03`) — Missing Audit Trail for Account Deletion Requests & Scheduled Anonymization
- **Severity:** `P2` (Compliance & Auditability)
- **Affected Files:** [`user.controller.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/user.controller.ts#L36-L42), [`privacy.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/users/privacy.service.ts#L137-L216), [`adminAuditLog.model.ts`](file:///C:/VYONEX/apps/backend/src/modules/admin/adminAuditLog.model.ts)
- **Observed Behavior:** Neither `privacyService.requestAccountDeletion` nor `privacyService.processDueAccountDeletions` records an entry in `AdminAuditLogModel` (or a dedicated compliance audit collection); `AdminAuditLogModel.countDocuments({ targetId: userId })` was confirmed to be `0`.
- **Expected Behavior:** Record non-PII compliance audit events (e.g., `USER_ACCOUNT_DELETION_REQUESTED`, `USER_ACCOUNT_ANONYMIZED`) with timestamp and `targetId` for regulatory traceability.
- **Status:** **Open**

### `DEF-023` (`DEF-S10-PRIV-04`) — Password Reset Flow Remains Operational for `BLOCKED` Pending-Deletion Accounts
- **Severity:** `P2` (Security / State Hygiene)
- **Affected Files:** [`auth.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/auth/auth.service.ts#L426-L490) (`authService.requestPasswordReset`, `authService.resetPassword`)
- **Observed Behavior:** Calling `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password` for a `BLOCKED` account prior to 30-day anonymization returns HTTP `200`, generates/persists `passwordResetTokenHash`, and updates `passwordHash` (though subsequent `POST /api/v1/auth/login` still fails with `403 ACCOUNT_BLOCKED`).
- **Expected Behavior:** `requestPasswordReset` should avoid issuing/dispatching reset tokens for `BLOCKED` or deletion-requested accounts (while keeping HTTP `{ accepted: true }` anti-enumeration behavior), and `resetPassword` should reject `BLOCKED` / deletion-requested accounts.
- **Status:** **Open**
