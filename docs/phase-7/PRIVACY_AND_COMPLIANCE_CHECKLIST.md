# VYONEX – Privacy, Compliance & User Safety Checklist

> [!IMPORTANT]
> **Legal Disclaimer**: These technical implementations and draft policy summaries support operational readiness under Indian Digital Personal Data Protection (DPDP) Act principles and platform safety best practices. They MUST be reviewed and signed off by qualified legal counsel before public launch.

---

## 1. DPDP Privacy Controls Implemented ([privacy.service.ts](file:///c:/VYONEX/apps/backend/src/modules/users/privacy.service.ts))

| Requirement | Endpoint / Mechanism | Status |
| --- | --- | --- |
| **Policy Versions & Disclosures** | `GET /api/v1/users/policies` returns `privacyPolicy`, `termsAndConditions`, `communityGuidelines`, `refundPolicy`, `aiDisclosure` versions & notices | **Implemented & Tested** |
| **Explicit User Consent Tracking** | `POST /api/v1/users/me/consent` persists `privacyConsentVersion` & `privacyConsentAcceptedAt` on `users` | **Implemented & Tested** |
| **Personal Data Export (Data Portability)** | `GET /api/v1/users/me/export` compiles account, profile, videos, projects, subscriptions, payments, rewards wallet & ledger (never exposing passwordHash or MFA secrets) | **Implemented & Tested** |
| **Account Erasure & Session Revocation** | `POST /api/v1/users/me/delete-account` revokes all active refresh tokens immediately, anonymizes public fields (`bio`, `website`), schedules cleanup window (`deletionScheduledAt`), and preserves immutable tax/payment/audit ledgers | **Implemented & Tested** |
| **Notification Preferences** | Per-conversation mute & in-app read status across Phases 2–6C | **Implemented** |

---

## 2. User Safety & Moderation Matrix

| Safety Feature | Implementation |
| --- | --- |
| **Video Moderation Gate** | Every uploaded video stays `PENDING_REVIEW` until Super Admin approval; unpublished/rejected videos never enter public feeds |
| **Content Reporting** | Users can report videos, comments, messages, projects, and sponsorship campaigns (`/reports`, `/messages/:id/reports`, `/projects/:id/reports`, `/sponsorships/reports`, `/videos/:id/translations/reports`) |
| **Moderation Appeals** | Creators can appeal rejected videos via `POST /videos/:id/appeal` |
| **Privacy-Scoped Admin Chat Inspection** | Admins can only inspect reported message context through `/admin/messages/reports/:id/context`, protected by `ADMIN_AUDIT_VIEW` + mandatory audit logging (`AdminAuditLogModel`) |
| **Self-Follow Prevention** | Enforced both in backend (`400 CANNOT_FOLLOW_SELF`) and UI components (`VideoFeedCard`, `DiscoverScreen`, `PublicProfileScreen`) |

---

## 3. Items Requiring Formal Legal / Compliance Sign-Off Prior to Launch
- Jurisdiction-specific Privacy Policy, Terms of Service, Creator Royalty/Sponsor Addendum, and Grievance Officer contact details required under Indian IT Rules & DPDP Act.
- Payment Gateway Merchant Privacy & Cancellation Disclosure approval (Razorpay onboarding).
- App Store / Google Play Data Safety & Account Deletion Web URL publication.
