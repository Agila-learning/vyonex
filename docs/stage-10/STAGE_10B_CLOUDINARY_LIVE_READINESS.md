# VYONEX Stage 10B – Cloudinary Free Live Readiness Report

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10B  
**Live Cloud Verification Status:** **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** *(awaiting Cloudinary Free account keys; code & unit validation verified)*

---

## 1. Free-Tier Limits & Adapter Safeguards

| Limit / Capability | Cloudinary Free Tier Specification | VYONEX Implementation Guard | File Evidence |
|---|---|---|---|
| **Monthly Quota** | 25 credits/month (1 credit = 1 GB storage OR 1 GB bandwidth OR 1,000 transformations) | Avoid unrequested auto-transcoding; limit QA test clips to short MP4s; upgrade to Plus or R2/S3 before public launch | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) |
| **Video Upload Size Cap** | 100 MB per video on Free tier | Default staging `MAX_VIDEO_SIZE_MB=95` in [`render.staging.yaml`](file:///C:/VYONEX/deploy/render.staging.yaml) and [`.env.staging.example`](file:///C:/VYONEX/apps/backend/.env.staging.example) | [`apps/backend/.env.staging.example`](file:///C:/VYONEX/apps/backend/.env.staging.example) |
| **Image / Raw Asset Cap** | 10 MB images / 10 MB raw documents on Free tier | `MAX_IMAGE_SIZE_MB=10` enforced pre-upload in `validateUploadInputs()` | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) |
| **Resource Types** | `image`, `video` (handles video + dubbed audio MP3/WAV), `raw` (PDF/DOC/VTT/SRT/CSV) | `resolveCloudinaryAssetDescriptor()` maps extensions & MIME prefixes to exact `resource_type` and normalized `public_id` | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) |
| **Private Delivery & Signed URLs** | Public `upload` vs restricted `authenticated` delivery + `s--XXXXXXXX--` SHA-1 delivery signature | `avatars`/`covers` -> `upload`; `videos`, `thumbnails`, `projects`, `campaigns`, `messages`, `subtitles`, `dubbed-audio` -> `authenticated` signed URLs; `CLOUDINARY_API_SECRET` strictly server-side | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) |
| **Object Deletion** | Signed `/destroy` POST with `invalidate=true` | `deleteObject(key)` retries transient 5xx/429 errors, invalidates CDN edge cache, and treats `"not found"` idempotently | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) |

---

## 2. Usage Monitoring & Live Probe Checklist

Once `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are added to staging:
1. Run `pnpm --filter @vyonex/backend verify:integrations` -> confirm `storage.status === "VERIFIED"`.
2. Execute 1 avatar image upload + 1 short (<10 MB) MP4 video upload + 1 FFmpeg trim + video delete test while checking Cloudinary Console **Dashboard -> Reports -> Usage (Credits/Storage/Bandwidth)**.
3. Confirm existing `S3StorageAdapter` (`STORAGE_PROVIDER=s3`) remains untouched for zero-downtime R2/S3 fallback if Cloudinary Free hits 20+ credits.
