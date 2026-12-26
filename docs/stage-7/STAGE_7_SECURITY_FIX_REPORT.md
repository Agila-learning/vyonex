# VYONEX Stage 7 – Security Fix Verification Report

**Date:** 2026-12-25  
**Scope:** `DEF-018` (Media Magic-Byte & Ownership Validation + Persistent Atomic TOTP Replay Defense), `DEF-017` (Strict `http:`/`https:` URL Scheme & IPv6 Bracket SSRF Hardening), `DEF-010` (User Block Enforcement), `DEF-011` (Chunked Video Upload Security & Magic-Byte Reassembly Verification)

---

## 1. `DEF-018` – Upload Validation Across Entry Points

### Root Cause Resolved
- Video, messaging attachment, and sponsorship upload endpoints already invoked `verifySafeMediaMagicBytes`, whereas profile uploads ([profile.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/profiles/profile.routes.ts), [profile.service.ts](file:///C:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts)) and project attachment uploads ([project.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/projects/project.routes.ts), [project.service.ts](file:///C:/VYONEX/apps/backend/src/modules/projects/services/project.service.ts)) only checked declared Multer MIME types.

### Implemented Hardening
- Extracted reusable `validateUploadedMediaFile`, `ALLOWED_IMAGE_EXTENSIONS`, `ALLOWED_IMAGE_MIME_TYPES`, `ALLOWED_DOCUMENT_EXTENSIONS`, `ALLOWED_DOCUMENT_MIME_TYPES`, `ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS`, and `ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES` in [fileValidation.ts](file:///C:/VYONEX/apps/backend/src/common/utils/fileValidation.ts).
- Validates non-empty payload, maximum file byte bounds, extension allowlist, MIME allowlist, MIME-to-extension family consistency, and `verifySafeMediaMagicBytes` binary signatures (JPEG/PNG/WEBP for avatars/covers; JPEG/PNG/WEBP/PDF/DOC/DOCX/TXT for project attachments; always blocking PE/ELF/shell headers and `<script`/`<svg`/`<!doctype html` payloads across all environments).
- Applied cleanly in `profile.routes.ts` + `profileService.uploadProfileMedia` and `project.routes.ts` + `projectService.uploadAttachment`.

---

## 2. `DEF-018` – Persistent, Atomic TOTP Step-Replay Prevention

### Root Cause Resolved
- `verifyTotpCode` in [totp.ts](file:///C:/VYONEX/apps/backend/src/modules/auth/totp.ts) verified codes across `offset ∈ [-1, 0, 1]` without tracking the last consumed time step, permitting identical 6-digit TOTP codes to be replayed within the active window or concurrently.

### Implemented Hardening
- Added `verifyTotpCodeWithStep(secret, candidateCode, stepSeconds = 30)` in [totp.ts](file:///C:/VYONEX/apps/backend/src/modules/auth/totp.ts) returning `{ valid, step }`.
- Added `adminMfaLastUsedStep` (`select: false`) to [user.model.ts](file:///C:/VYONEX/apps/backend/src/modules/users/user.model.ts).
- Updated `login`, `enableAdminMfa`, and `disableAdminMfa` in [auth.service.ts](file:///C:/VYONEX/apps/backend/src/modules/auth/auth.service.ts) to perform atomic MongoDB `UserModel.findOneAndUpdate` claims requiring `{ $or: [{ adminMfaLastUsedStep: { $exists: false } }, { adminMfaLastUsedStep: null }, { adminMfaLastUsedStep: { $lt: totpMatch.step } }] }`.
- Replayed sequential or concurrent (`Promise.all`) logins using the same TOTP step fail deterministically with HTTP `401` (`MFA_CODE_REPLAYED`) and record `TOTP_STEP_REPLAY` telemetry.

---

## 3. `DEF-017` – Strict URL Scheme & SSRF Hardening

- Created shared [url.ts](file:///C:/VYONEX/packages/validation/src/url.ts) (`isSafeHttpUrl`, `httpUrlSchema`, `optionalHttpUrlSchema`) requiring explicit `http:` or `https:` URL protocols.
- Replaced bare `.url()` schemas across [index.ts](file:///C:/VYONEX/packages/validation/src/index.ts), [phase2.ts](file:///C:/VYONEX/packages/validation/src/phase2.ts), [phase3.ts](file:///C:/VYONEX/packages/validation/src/phase3.ts), [phase5.ts](file:///C:/VYONEX/packages/validation/src/phase5.ts), and [phase6c.ts](file:///C:/VYONEX/packages/validation/src/phase6c.ts) so `javascript:`, `data:`, `vbscript:`, `file://`, and `ftp://` URLs are rejected across profiles, social links, portfolios, projects, affiliate links, and rewards.
- Updated [ssrfGuard.ts](file:///C:/VYONEX/apps/backend/src/common/utils/ssrfGuard.ts) to strip IPv6 brackets/zone indices (`[::1]`), block `::`, `::1`, `0:0:0:0:0:0:0:1`, `::ffff:` IPv4-mapped private targets, `.localhost`/`.local`/`.internal`, and raw integer/hex IP encodings, and invoked `assertSafeExternalUrl` + `isSafeHttpUrl` inside `profileService.updateMyProfile` for both `website` and `socialLinks`.

---

## 4. `DEF-010` – User Blocking Enforcement

- Created [userBlock.model.ts](file:///C:/VYONEX/apps/backend/src/modules/interactions/userBlock.model.ts) and [block.service.ts](file:///C:/VYONEX/apps/backend/src/modules/interactions/block.service.ts), wired to `GET /users/me/blocked`, `POST /users/:id/block`, and `DELETE /users/:id/block` in [interaction.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/interactions/interaction.routes.ts).
- Enforced block rules across mutual follow severing & count sync, new follows, video comments/replies ([interaction.service.ts](file:///C:/VYONEX/apps/backend/src/modules/interactions/interaction.service.ts)), direct conversations & `DIRECT` message sending ([messaging.service.ts](file:///C:/VYONEX/apps/backend/src/modules/messaging/messaging.service.ts)), customer enquiries ([lead.service.ts](file:///C:/VYONEX/apps/backend/src/modules/leads/services/lead.service.ts)), public profile views (`403 USER_BLOCKED` for blocked viewers while setting `isBlockedByMe` for blockers in [profile.service.ts](file:///C:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts)), video feeds ([video.service.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/video.service.ts)), and discovery ([discover.service.ts](file:///C:/VYONEX/apps/backend/src/modules/discover/discover.service.ts)).

---

## 5. `DEF-011` – Chunked Video Upload Security

- Created [chunkUploadSession.model.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/chunkUploadSession.model.ts) and [chunkUpload.service.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/chunkUpload.service.ts) enforcing creator ownership, extension/MIME checks, size & chunk-count limits (`<= 250` chunks), chunk bounds, SHA-256 verification, idempotent duplicate chunk handling, non-public `os.tmpdir()/vyonex-chunks` staging (never reachable under `/api/v1/media`), final reassembled `verifySafeMediaMagicBytes(assembled, 'video')`, validated trim metadata (`trimStartSeconds`, `trimEndSeconds`), and expired session cleanup inside [workerCoordinator.ts](file:///C:/VYONEX/apps/backend/src/common/workers/workerCoordinator.ts).
