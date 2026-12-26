# VYONEX – Business Enquiry Policy

## 1. Public Submission & Subscription Policy

- Visitors (both unauthenticated guests and signed-in VYONEX members) can submit enquiries through eligible business profiles, videos, product/service tags, and marketplace projects without paying or holding a subscription.
- Receiving businesses with expired trials or expired memberships continue receiving incoming enquiries in `business_leads`.
- Accessing protected CRM capabilities (viewing lead lists, unmasked customer phone/email, pipeline notes, follow-ups, analytics, team access, or conversion updates) requires an active `BUSINESS_LEAD_CRM` entitlement (7-day trial, ₹149/month Premium membership, or `SUPER_ADMIN` override).

## 2. India Input Standards

- Customer mobile numbers must match Indian 10-digit mobile rules (`^(?:\+?91)?[6-9]\d{9}$`) and are normalized to `+91XXXXXXXXXX`.
- Optional location inputs validate 6-digit Indian PIN codes (`^[1-9]\d{5}$`) and reuse the Phase 1 Indian state/district catalog (`VIndiaLocationPicker`).

## 3. Anti-Spam & Duplicate Handling

- **Rate Limiting:** Dedicated Express rate limiter (`createEnquirySpamRateLimiter`) limits burst submissions to 20 requests per 15 minutes per client IP.
- **Per-Sender Daily Limit:** Configurable per-business daily cap (`maxEnquiriesPerSenderPerDay`, default `5`, range `1–50`) prevents flood spam from the same mobile number (`429 ENQUIRY_DAILY_LIMIT_EXCEEDED`).
- **Duplicate Detection:** Configurable `duplicateWindowHours` (default `24` hours, range `1–720`). Legitimate repeat enquiries are still persisted rather than silently dropped, and marked with `isDuplicateFlagged: true` and `duplicateOfLeadId`.
- **Self-Enquiry Prevention:** Signed-in business owners cannot submit enquiries to their own account (`400 SELF_ENQUIRY_NOT_ALLOWED`).
- **Opt-Out Controls:** Businesses can disable incoming enquiries globally (`enquiriesEnabled: false`) or per video (`video.enquiriesEnabled: false`).
