# VYONEX Stage 10I – GitHub Release Checklist & Security Sign-Off

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10I  
**Push / Deploy Gate:** **HOLDING FOR EXPLICIT USER APPROVAL** *(do not auto-push)*

---

## 1. Security & Leak Verification Results

| Check | Command / Evidence | Result |
|---|---|---|
| **Tracked `.env` & JSON Check** | `git ls-files \| Select-String "\.env\|secret\|firebase\|google-services"` | Zero `.env` secrets, zero Firebase service-account JSONs, zero `google-services.json` tracked (`only *.example` templates tracked) |
| **`.gitignore` Rule Coverage** | `git check-ignore -v apps/backend/.env apps/backend/.env.staging apps/user-mobile/google-services.json apps/admin-mobile/google-services.json firebase-adminsdk.json` | All 5 test paths matched [`.gitignore`](file:///C:/VYONEX/.gitignore#L14-L28) |
| **Repository & Bundle Secret Scan** | Regex scan across all `git ls-files` and `apps/admin-web/dist` (`xkeysib-`, `xsmtpsib-`, `sk-proj-`, `rzp_live_`, `BEGIN PRIVATE KEY`, `mongodb+srv://` w/ creds) | `TRACKED_SECRET_HITS=0`, `ADMIN_WEB_DIST_SECRET_HITS=0` |
| **Strict Env Separation (`env.ts`)** | `NODE_ENV=staging` enforces `RAZORPAY_MODE !== 'live'`, `ADMIN_MFA_REQUIRED=true`, non-`local` storage, no `vyonex_test`, distinct JWT secrets, explicit `CLIENT_ORIGINS` without `*` | Verified in [`cloudinary-adapter.unit.test.ts`](file:///C:/VYONEX/apps/backend/tests/cloudinary-adapter.unit.test.ts) |
| **One-Time Admin Bootstrap (`seed.ts`)** | Blocks duplicate admin creation, weak/placeholder passwords, and silent non-admin elevation | Verified in [`seed.ts`](file:///C:/VYONEX/apps/backend/src/scripts/seed.ts) & [`stage10b-readiness.integration.test.ts`](file:///C:/VYONEX/apps/backend/tests/stage10b-readiness.integration.test.ts) |

---

## 2. Pre-Push Remediation Required

1. **Rotate Credentials Pasted in Chat:** Rotate the Cloudinary secret, Razorpay Test secret, OpenAI API key, and Brevo SMTP key previously pasted into chat before production launch; keep staging/production secrets exclusively inside Render / EAS secret vaults.
2. **Preserve Clean Files:** Do not stage `.env`, `.env.staging`, `google-services.json`, or Firebase `.json` files manually via `git add -f`.

---

## 3. Recommended GitHub Release Commands (Run Only When Approved)

```bash
# 1. Inspect staged diff cleanly
git status --short
git diff --stat

# 2. Stage all tracked updates and new modules/docs
git add .

# 3. Verify no forbidden secret files are staged
git status --short | grep -E "\.env$|\.env\.staging|google-services|firebase-adminsdk" || echo "CLEAN"

# 4. Commit with recommended message
git commit -m "feat(platform): complete Phases 1-7, Stage 8-9 verification, and Stage 10 zero-cost staging integrations"

# 5. Push to approved branch (staging deploy branch)
git push origin HEAD
```
