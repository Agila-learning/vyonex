import { AccountRole, USER_ASSIGNABLE_ROLES } from './index';

export const IDENTITY_VERIFICATION_STATUSES = [
  'UNVERIFIED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
  'EXPIRED',
] as const;
export type IdentityVerificationStatus = (typeof IDENTITY_VERIFICATION_STATUSES)[number];

export const ROLE_VERIFICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'VERIFIED',
  'REJECTED',
  'EXPIRED',
] as const;
export type RoleVerificationStatus = (typeof ROLE_VERIFICATION_STATUSES)[number];

export type RoleVerificationDisplayStatus = 'NOT_SUBMITTED' | RoleVerificationStatus;

export const ROLE_VERIFICATION_EVIDENCE_TYPES = [
  'BUSINESS_REGISTRATION',
  'PORTFOLIO_SAMPLE',
  'PUBLIC_CREATOR_CHANNEL',
  'BRAND_AUTHORIZATION',
  'SPONSORSHIP_CAPABILITY',
  'ORGANIZATION_AFFILIATION',
  'CLIENT_CREDENTIAL',
] as const;
export type RoleVerificationEvidenceType = (typeof ROLE_VERIFICATION_EVIDENCE_TYPES)[number];

export const EVIDENCE_TYPE_LABELS: Record<RoleVerificationEvidenceType, string> = {
  BUSINESS_REGISTRATION: 'Business Registration / GSTIN / Udyam Extract',
  PORTFOLIO_SAMPLE: 'Work Samples, GitHub / Behance / Case Study Portfolio',
  PUBLIC_CREATOR_CHANNEL: 'Public Creator Profile & Audience Insights Screenshot',
  BRAND_AUTHORIZATION: 'Official Brand Domain or Company Authorization',
  SPONSORSHIP_CAPABILITY: 'Sponsorship History & Organization Capability Profile',
  ORGANIZATION_AFFILIATION: 'Organization Affiliation or Team Role Confirmation',
  CLIENT_CREDENTIAL: 'Past Client Work Reference or Project Credential',
};

export interface RoleVerificationPolicy {
  accountRole: AccountRole;
  title: string;
  whyNeeded: string;
  acceptedEvidenceTypes: RoleVerificationEvidenceType[];
  requiredInfo: string[];
  optionalInfo: string[];
  govtIdRequired: false;
  validityDays: number;
  capabilityNote: string;
  privacyExplanation: string;
  reviewExpectationNotice: string;
}

export const ROLE_VERIFICATION_POLICIES: Record<string, RoleVerificationPolicy> = {
  COMPANY_OWNER: {
    accountRole: 'COMPANY_OWNER',
    title: 'Company Owner Verification',
    whyNeeded:
      'Confirms your business entity operates legitimately so buyers and partners trust your FIC VYONEX company badge.',
    acceptedEvidenceTypes: [
      'BUSINESS_REGISTRATION',
      'BRAND_AUTHORIZATION',
      'ORGANIZATION_AFFILIATION',
    ],
    requiredInfo: [
      'Registered company or trade name',
      'Public business website, GSTIN/Udyam/CIN extract, or authorization letter PDF/image',
    ],
    optionalInfo: ['Company LinkedIn page or operating address confirmation'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote:
      'Basic company profiles and browsing remain open without verification; verified status unlocks the Verified Company Owner role badge and verified business signals.',
    privacyExplanation:
      'No personal government ID (Aadhaar/Passport) is required. Submitted files are stored privately and visible only to you and authorized review administrators.',
    reviewExpectationNotice:
      'Reviewed sequentially by FIC VYONEX governance administrators. You will be notified once review status changes.',
  },
  PROJECT_OWNER: {
    accountRole: 'PROJECT_OWNER',
    title: 'Project Owner Verification',
    whyNeeded:
      'Establishes credibility when publishing high-value project opportunities and onboarding collaborators.',
    acceptedEvidenceTypes: [
      'BUSINESS_REGISTRATION',
      'ORGANIZATION_AFFILIATION',
      'PORTFOLIO_SAMPLE',
    ],
    requiredInfo: ['Project organization or initiative summary', 'Business/team link or supporting PDF/image'],
    optionalInfo: ['Previous delivered project links'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote:
      'Project browsing and ordinary collaboration remain accessible; verification adds the Verified Project Owner badge to your role.',
    privacyExplanation:
      'Personal government ID is not required. Supporting evidence is kept private and never exposed publicly.',
    reviewExpectationNotice:
      'Reviewed manually by authorized administrators without fixed SLA promises.',
  },
  FREELANCER: {
    accountRole: 'FREELANCER',
    title: 'Freelancer Credential Verification',
    whyNeeded:
      'Demonstrates real delivery skills and client track record with an independent Verified Freelancer badge.',
    acceptedEvidenceTypes: [
      'PORTFOLIO_SAMPLE',
      'CLIENT_CREDENTIAL',
      'ORGANIZATION_AFFILIATION',
    ],
    requiredInfo: ['Summary of domain expertise', 'At least one portfolio link, code/design sample, or credential PDF/image'],
    optionalInfo: ['Public GitHub, Behance, Dribbble, or LinkedIn URL'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote:
      'Freelancers can maintain profiles and browse/apply to open projects freely without verification; verified status unlocks the Verified Freelancer badge.',
    privacyExplanation:
      'No government ID is requested. Only professional work samples and client-safe proof are reviewed.',
    reviewExpectationNotice: 'Manually checked by FIC VYONEX reviewers; status updates trigger in-app notifications.',
  },
  INFLUENCER: {
    accountRole: 'INFLUENCER',
    title: 'Influencer Audience Verification',
    whyNeeded:
      'Verifies channel ownership and audience reach independently for brand-creator discovery without sharing company documents.',
    acceptedEvidenceTypes: [
      'PUBLIC_CREATOR_CHANNEL',
      'PORTFOLIO_SAMPLE',
      'CLIENT_CREDENTIAL',
    ],
    requiredInfo: ['Primary public channel handle/URL', 'Reach/analytics screenshot or public profile proof'],
    optionalInfo: ['Audience demographic summary or brand collab examples'],
    govtIdRequired: false,
    validityDays: 180,
    capabilityNote:
      'Independent from Company Owner or Sponsor verification; grants the Verified Influencer role badge once approved.',
    privacyExplanation:
      'Government ID is not collected. Analytics screenshots remain strictly private to reviewers.',
    reviewExpectationNotice: 'Reviewed periodically (valid 180 days before renewal).',
  },
  SPONSOR: {
    accountRole: 'SPONSOR',
    title: 'Sponsor Capability Verification',
    whyNeeded:
      'Confirms genuine organization identity and sponsorship readiness before displaying the Verified Sponsor badge.',
    acceptedEvidenceTypes: [
      'SPONSORSHIP_CAPABILITY',
      'BUSINESS_REGISTRATION',
      'BRAND_AUTHORIZATION',
    ],
    requiredInfo: ['Sponsoring organization name & website', 'Business/sponsorship capability documentation or domain proof'],
    optionalInfo: ['Past sponsored event or creator campaign link'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote:
      'A Sponsor never inherits Company Owner verification automatically and must verify Sponsor evidence independently.',
    privacyExplanation:
      'Do not upload personal bank passwords, card numbers, or personal government IDs.',
    reviewExpectationNotice: 'Manually reviewed by authorized trust & safety administrators.',
  },
  CONTENT_CREATOR: {
    accountRole: 'CONTENT_CREATOR',
    title: 'Content Creator Verification',
    whyNeeded: 'Confirms original content authorship and published business video portfolio.',
    acceptedEvidenceTypes: ['PUBLIC_CREATOR_CHANNEL', 'PORTFOLIO_SAMPLE'],
    requiredInfo: ['Creator channel/portfolio link and content ownership summary'],
    optionalInfo: ['Published showcase links or analytics snapshot'],
    govtIdRequired: false,
    validityDays: 180,
    capabilityNote: 'All creators may upload business videos for moderation freely; verified status grants the Verified Content Creator badge.',
    privacyExplanation: 'Government ID is never required for Content Creator verification.',
    reviewExpectationNotice: 'Reviewed manually; valid for 180 days per verification cycle.',
  },
  BRAND_ADVERTISER: {
    accountRole: 'BRAND_ADVERTISER',
    title: 'Brand Advertiser Authorization',
    whyNeeded: 'Verifies brand representation authorization before launching brand-verified campaigns.',
    acceptedEvidenceTypes: ['BRAND_AUTHORIZATION', 'BUSINESS_REGISTRATION'],
    requiredInfo: ['Brand name & official domain URL', 'Authorization letter or registered business document'],
    optionalInfo: ['Marketing contact designation'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote: 'Required only where verified brand advertiser status is enabled; grants Verified Brand Advertiser badge.',
    privacyExplanation: 'Only business/brand authorization artifacts are stored privately for review.',
    reviewExpectationNotice: 'Reviewed by FIC VYONEX admin governance team.',
  },
  SPONSORSHIP_MANAGER: {
    accountRole: 'SPONSORSHIP_MANAGER',
    title: 'Sponsorship Manager Verification',
    whyNeeded: 'Confirms agency or organization mandate to coordinate sponsorship deals.',
    acceptedEvidenceTypes: [
      'ORGANIZATION_AFFILIATION',
      'SPONSORSHIP_CAPABILITY',
      'CLIENT_CREDENTIAL',
    ],
    requiredInfo: ['Agency or organization name', 'Role affiliation confirmation or managed campaign proof'],
    optionalInfo: ['Agency website or portfolio deck'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote: 'Grants Verified Sponsorship Manager badge without affecting existing campaign tools.',
    privacyExplanation: 'No personal government ID required; uploaded docs are private.',
    reviewExpectationNotice: 'Manually verified by authorized administrators.',
  },
  MARKETING_PARTNER: {
    accountRole: 'MARKETING_PARTNER',
    title: 'Marketing Partner Verification',
    whyNeeded: 'Validates campaign execution portfolio and commercial agency affiliation.',
    acceptedEvidenceTypes: [
      'PORTFOLIO_SAMPLE',
      'ORGANIZATION_AFFILIATION',
      'BUSINESS_REGISTRATION',
    ],
    requiredInfo: ['Agency/partner summary and case study/portfolio evidence'],
    optionalInfo: ['Partner website and client references'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote: 'Unlocks the Verified Marketing Partner role badge independently of other roles.',
    privacyExplanation: 'Submitted files stay private to the owner and reviewers.',
    reviewExpectationNotice: 'Manually reviewed in submission order.',
  },
  CAMPAIGN_MANAGER: {
    accountRole: 'CAMPAIGN_MANAGER',
    title: 'Campaign Manager Verification',
    whyNeeded: 'Confirms proven campaign operations history or brand agency authorization.',
    acceptedEvidenceTypes: [
      'ORGANIZATION_AFFILIATION',
      'PORTFOLIO_SAMPLE',
      'CLIENT_CREDENTIAL',
    ],
    requiredInfo: ['Organization/agency reference and campaign track record summary'],
    optionalInfo: ['Previous campaign links or authorization letter'],
    govtIdRequired: false,
    validityDays: 365,
    capabilityNote: 'Grants Verified Campaign Manager badge without blocking non-verified access.',
    privacyExplanation: 'Personal government identification documents are not collected.',
    reviewExpectationNotice: 'Manually verified by trust & safety administrators.',
  },
};

export interface RoleVerificationEvidenceRef {
  id: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storageKey?: string;
  externalUrl?: string;
  note?: string;
  uploadedAt: string;
}

export interface RoleVerificationHistoryEntry {
  fromStatus?: RoleVerificationStatus;
  toStatus: RoleVerificationStatus;
  actorId: string;
  actorEmail?: string;
  note?: string;
  changedAt: string;
}

export interface PublicRoleVerificationSummary {
  accountRole: AccountRole;
  verificationStatus: RoleVerificationDisplayStatus;
  verifiedAt?: string;
  expiryDate?: string;
}

export interface RoleVerificationRecordItem {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  userRoles?: AccountRole[];
  accountRole: AccountRole;
  verificationStatus: RoleVerificationStatus;
  evidenceType: RoleVerificationEvidenceType;
  summary: string;
  organizationOrHandle?: string;
  evidenceReferences: RoleVerificationEvidenceRef[];
  verificationVersion: number;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewerEmail?: string;
  rejectionReason?: string;
  expiryDate?: string;
  history: RoleVerificationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type RoleVerificationReviewAction =
  | 'MARK_UNDER_REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'REQUEST_RESUBMISSION';

export const VERIFIABLE_ACCOUNT_ROLES = USER_ASSIGNABLE_ROLES;
