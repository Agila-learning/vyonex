# VYONEX – Lead Privacy & Security Architecture

## 1. Guest Lookup Token Protection

- Every submitted enquiry generates a random `VX-ENQ-XXXXXXXX` reference and a 24-byte (`48` hex char) cryptographic `guestLookupToken`.
- Only `SHA-256(guestLookupToken)` is stored in `business_leads.guestLookupTokenHash` (`select: false` on schema).
- `GET /api/v1/leads/enquiries/reference/:ref` NEVER reveals enquiry data by reference number alone (`403 ENQUIRY_LOOKUP_DENIED`). Callers must either:
  1. Authenticate as the originating `customerUserId`, OR
  2. Supply the matching raw token (`?token=...` or `x-enquiry-token` header), verified with constant-time comparison (`crypto.timingSafeEqual`).

## 2. Customer vs Internal Projection Separation

- `toCustomerEnquiryDTO` explicitly maps ONLY customer-safe fields: `referenceNumber`, `businessUserId`, `businessName`, `source`, `sourceLabel`, `productOrService`, `enquiryCategory`, `budgetRange`, `requirementDescription`, `preferredContactMethod`, `preferredContactTime`, `status`, `customerVisibleResponse`, `respondedAt`, `linkedConversationId`, and timestamps.
- `internalNotes`, `estimatedDealValuePaise`, `actualConvertedValuePaise`, `assignedToUserId`, `assignedToName`, `lostReason`, `guestLookupTokenHash`, and `submitterIpHash` are NEVER returned on customer routes or notifications.

## 3. Team Member Isolation & Revocation

- Every protected CRM endpoint resolves business access via `leadService.resolveBusinessAccess` and `leadService.assertLeadAccess`.
- Cross-business reads/writes return `403 CRM_ACCESS_DENIED`.
- Team members with `canViewAllLeads: false` are strictly confined to leads where `assignedToUserId === requesterId`.
- Revoking a team member (`DELETE /api/v1/leads/team/:memberUserId`) marks `isActive: false`, sets `revokedAt`, immediately blocks all protected requests (`403`), and unassigns open leads from the revoked member.

## 4. Super Admin Masking & Audited Reveal

- `GET /api/v1/admin/leads` and `GET /api/v1/admin/leads/:leadId` return `maskedPhone` (e.g., `+91******1234`) and `maskedEmail` (e.g., `r***@domain.in`), with zero internal business notes or deal figures.
- Unmasking customer contact (`POST /api/v1/admin/leads/:leadId/reveal-contact`) requires `PERMISSIONS.ADMIN_USER_UPDATE`, a written `reason` (`>= 5` chars), and persists an immutable `AdminAuditLogModel` record (`action: 'ADMIN_LEAD_CONTACT_REVEAL'`).
