# VYONEX – Cloudinary Integration Assessment

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Existing Storage & Security Architecture

- Backend storage services implement `IStorageAdapter` in [storage.types.ts](file:///C:/VYONEX/apps/backend/src/common/storage/storage.types.ts) (`saveFile`, `getReadUrl`, `getSignedUploadUrl`, `deleteObject`, `initResumableUpload`).
- Video moderation ([video.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/video.routes.ts), [video.service.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/video.service.ts)), chunk reassembly ([chunkUpload.service.ts](file:///C:/VYONEX/apps/backend/src/modules/videos/chunkUpload.service.ts)), profile images ([profile.service.ts](file:///C:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts)), project attachments ([project.service.ts](file:///C:/VYONEX/apps/backend/src/modules/projects/services/project.service.ts)), message attachments ([messaging.service.ts](file:///C:/VYONEX/apps/backend/src/modules/messaging/messaging.service.ts)), and campaign assets ([campaign.service.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/services/campaign.service.ts)) validate magic bytes via `verifySafeMediaMagicBytes` and restrict access using ownership/moderation checks (`media.routes.ts` and `DEF-001` authorization).

---

## 2. Recommended Cloudinary Integration Pattern

Implement a new `CloudinaryStorageAdapter` selected when `STORAGE_PROVIDER=cloudinary` without changing business models:

1. **Server-Generated Signed Uploads (Zero Client Secrets):** Keep `CLOUDINARY_API_SECRET` strictly in backend env; sign upload parameters (`folder`, `resource_type`, `type: 'authenticated'`, `timestamp`, `signature`) server-side or stream validated Multer/chunk buffers via Cloudinary SDK from backend after `verifySafeMediaMagicBytes`.
2. **Moderation & Access Restriction:**
   - Upload pending videos, private project attachments, campaign drafts, and DM attachments with `type: 'authenticated'` (or `access_mode: 'authenticated'`), NEVER as unsigned `public` assets.
   - `getReadUrl(key, expiresInSeconds)` checks authorization (`PUBLISHED` vs owner/admin/project member/conversation participant) and issues time-limited Cloudinary signed delivery URLs (`sign_url: true`, short TTL).
3. **Media Record & Ownership Continuity:**
   - Store Cloudinary `public_id` inside existing `storageKey` (and optionally `storageProvider: 'cloudinary'` when expanding the enum), avoiding duplicate media collections.
   - Support deletion via `cloudinary.uploader.destroy(storageKey, { resource_type, type: 'authenticated', invalidate: true })` during `deleteVideo`, `processVideoTrim` source cleanup, and `runMediaCleanupSweep`.
4. **Magic-Byte & Size Enforcement:** Retain existing server validation (`validateUploadedMediaFile`, `verifySafeMediaMagicBytes`) before committing assets to Cloudinary or triggering Cloudinary webhooks on direct-to-cloud uploads.

---

## 3. Free Plan Constraints (`25 Credits/Mo` & `100 MB` Video Cap)

| Constraint | Impact on VYONEX | Mitigation / Upgrade Trigger |
|---|---|---|
| **25 Monthly Credits** (`1 credit` = 1,000 transformations OR 1 GB storage OR 1 GB bandwidth) | Sufficient only for dev, QA, and tiny demos; a single active creator cohort streaming HD videos can exhaust 25 GB bandwidth within days. | Cache CDN responses, generate only necessary thumbnail/HLS renditions, limit automatic dubbing/transcoding, upgrade to **Cloudinary Plus ($89/mo)** or migrate video delivery to **S3 + CloudFront** before public launch. |
| **100 MB Max Video Upload (Free Tier)** | Current backend `MAX_VIDEO_SIZE_MB` defaults to `250 MB` (`chunkUpload.service.ts` supports up to 250 MB). Direct upload > 100 MB fails on Cloudinary Free. | Enforce `MAX_VIDEO_SIZE_MB=95` while on Cloudinary Free, or enable chunked upload + backend compression via `ffmpeg-static` before pushing to Cloudinary, or upgrade plan. |
| **250K Max Assets & API Rate Limits** | Adequate for initial launch; raw files (`.pdf`, `.docx`, `.srt`, `.vtt`) use `resource_type: 'raw'`. | Clean orphaned drafts via existing `runMediaCleanupSweep()`. |
