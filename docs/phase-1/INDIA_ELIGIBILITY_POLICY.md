# VYONEX – INDIA ELIGIBILITY POLICY

**Version:** 1.0 (Phase 1 Foundation)  
**Primary Market:** Republic of India (`IN` / `+91` / `INR ₹`)  
**Status:** Enforced in application validation & Super Admin review workflows; statutory terms require qualified Indian legal counsel review before production launch.

---

## 1. Supported Market & Currency

- VYONEX operates initially for users, freelancers, creators, startups, and businesses operating within **India**.
- Default country is locked to **India**, default calling code is **`+91`**, and default currency is **`INR` (`₹`)**.
- Unsupported international countries are not exposed as active onboarding markets in Phase 1 (the `IndiaLocationModel` and `PlatformPolicyModel` schemas are structured for future country expansion without rewriting business logic).

---

## 2. Eligibility Criteria & Evaluation Rules

India eligibility is evaluated automatically by `platformService.evaluateIndiaEligibility` ([platform.service.ts](file:///c:/VYONEX/apps/backend/src/modules/platform/platform.service.ts)) and reviewed by Super Admin:

| Signal | Validation Rule | Resulting Status |
| --- | --- | --- |
| Explicit non-India country outside supported scope | Country ≠ `"India"` (case-insensitive) | `INELIGIBLE` |
| Country = `"India"` + valid Indian State/UT + valid 6-digit PIN (`^[1-9]\d{5}$`) (or valid `+91` 10-digit mobile starting `6–9` when provided) | Deterministic server validation | `ELIGIBLE` |
| Country = `"India"` missing complete PIN / State details or flagged for documentary review | Partial India profile / manual review | `REVIEW_REQUIRED` (or `INELIGIBLE` on rejection via `POST /api/v1/admin/platform/businesses/:userId/verify`) |

### Phone & PIN Code Validation (`@vyonex/shared-utils`)
- **Indian Mobile Numbers:** Validated via `isValidIndianPhoneNumber` and normalized to `+91XXXXXXXXXX` (`[6-9]\d{9}`).
- **Indian PIN Codes:** Validated via `isValidIndianPinCode` (`^[1-9]\d{5}$`) with canonical 28 States + 8 Union Territories catalog (`INDIA_STATES_AND_UTS`).

---

## 3. Business Verification vs Self-Declared Information

1. Users may classify themselves (`BUSINESS_PROFILE_TYPES`) and self-declare Indian location, operating address, products/services, and service coverage areas.
2. **Privacy Control:** Private contact phone/email remain masked unless permitted by profile privacy settings, and private details are excluded from public discovery listings.
3. **Verified Indian Business Badge (`businessVerificationStatus = VERIFIED`):** Granted **only** after explicit Super Admin review (`POST /api/v1/admin/platform/businesses/:userId/verify`), logged in `adminAuditLogs`, and notified to the user. Self-submission (`/profiles/me/request-verification`) sets status to `PENDING` only.
4. **No Fabricated Certifications:** VYONEX does not claim MCA, GSTIN, MSME/Udyam, RBI, or statutory government verification unless verified through an authorised process reviewed by Super Admin and legal/compliance counsel.

---

## 4. Legal & Regulatory Review Checklist (Non-Automated)

The following items require sign-off from qualified Indian legal and tax professionals prior to commercial operation:
- Terms of Service & Community Guidelines under Indian IT Act / Intermediary Guidelines.
- DPDP Act consent notice, data retention, and account deletion timelines.
- GST invoicing, TDS/TCS obligations, and RBI UPI AutoPay / e-Mandate wording for memberships and project commission.
