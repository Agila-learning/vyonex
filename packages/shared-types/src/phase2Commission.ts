export const DEFAULT_PROJECT_COMMISSION_BPS = 500;
export const DEFAULT_PROJECT_COMMISSION_PERCENT = 5;

export const PROJECT_PAYMENT_STATUSES = [
  'INITIATED',
  'PROCESSING',
  'VERIFIED',
  'FAILED',
  'REFUND_PENDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'DISPUTED',
  'REVERSED',
] as const;

export type ProjectPaymentStatus = (typeof PROJECT_PAYMENT_STATUSES)[number];

export const PROJECT_PAYMENT_VERIFICATION_STATUSES = [
  'UNVERIFIED',
  'SIGNATURE_VERIFIED',
  'WEBHOOK_VERIFIED',
  'ADMIN_RECONCILED',
  'MANUAL_EXTERNAL_RECORD',
  'FAILED',
] as const;

export type ProjectPaymentVerificationStatus =
  (typeof PROJECT_PAYMENT_VERIFICATION_STATUSES)[number];

export const PROJECT_COMMISSION_LEDGER_TYPES = [
  'COMMISSION_CHARGE',
  'PARTIAL_REFUND_REVERSAL',
  'FULL_REFUND_REVERSAL',
  'DISPUTE_REVERSAL',
  'ADJUSTMENT',
] as const;

export type ProjectCommissionLedgerType = (typeof PROJECT_COMMISSION_LEDGER_TYPES)[number];

export const PROJECT_REFUND_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'REJECTED',
] as const;

export type ProjectRefundStatus = (typeof PROJECT_REFUND_STATUSES)[number];

export const PROJECT_AGREEMENT_STATUSES = [
  'ACTIVE',
  'SUPERSEDED_FOR_FUTURE',
  'VOIDED',
] as const;

export type ProjectAgreementStatus = (typeof PROJECT_AGREEMENT_STATUSES)[number];

export const PROJECT_SETTLEMENT_STATUSES = [
  'NOT_APPLICABLE',
  'SETTLEMENT_PENDING_MANUAL_OR_ROUTE',
  'ROUTE_TRANSFER_INITIATED',
] as const;

export type ProjectSettlementStatus = (typeof PROJECT_SETTLEMENT_STATUSES)[number];

export const COMMISSION_PAYMENT_TYPES = [
  'MILESTONE',
  'FIXED_BUDGET',
  'HOURLY',
  'MONTHLY',
] as const;

export type CommissionPaymentType = (typeof COMMISSION_PAYMENT_TYPES)[number];

export interface ProjectCommissionConfigAuditEntry {
  policyVersion: number;
  defaultRatePercent: number;
  defaultRateBps: number;
  enabled: boolean;
  effectiveStartDate: string;
  effectiveEndDate?: string;
  applicableCategories: string[];
  applicablePaymentTypes: CommissionPaymentType[];
  modifiedByAdminId: string;
  modifiedByEmail?: string;
  changeNote: string;
  changedAt: string;
}

export interface ProjectCommissionConfigItem {
  id: string;
  policyVersion: number;
  defaultRatePercent: number;
  defaultRateBps: number;
  enabled: boolean;
  effectiveStartDate: string;
  effectiveEndDate?: string;
  applicableCategories: string[];
  applicablePaymentTypes: CommissionPaymentType[];
  requireAgreementBeforeAcceptance: boolean;
  termsSummary: string;
  updatedByAdminId?: string;
  auditHistory: ProjectCommissionConfigAuditEntry[];
  updatedAt: string;
}

export interface ProjectCommissionAgreementItem {
  id: string;
  projectId: string;
  projectTitle?: string;
  projectOwnerId: string;
  participatingUserIds: string[];
  applicationId?: string;
  agreementVersion: number;
  commissionRatePercent: number;
  commissionRateBps: number;
  termsSnapshot: string;
  acceptedAt: string;
  acceptingUserId: string;
  acceptingUserName?: string;
  status: ProjectAgreementStatus;
  createdAt: string;
}

export interface ProjectCommissionDisclosureResponse {
  projectId: string;
  projectTitle: string;
  commissionApplicable: boolean;
  commissionRatePercent: number;
  commissionRateBps: number;
  policyVersion: number;
  effectiveStartDate: string;
  effectiveEndDate?: string;
  termsSnapshot: string;
  exampleBreakdown: {
    grossPaise: number;
    commissionPaise: number;
    ownerNetPaise: number;
  };
  hasActiveAcceptedAgreement: boolean;
  requiresNewAcceptanceForPolicyUpdate: boolean;
  activeAgreement?: ProjectCommissionAgreementItem;
}

export interface ProjectPaymentTransactionItem {
  id: string;
  internalTransactionRef: string;
  projectId: string;
  projectTitle?: string;
  milestoneId: string;
  milestoneTitle?: string;
  payerId: string;
  payerName?: string;
  payeeId: string;
  payeeName?: string;
  agreementId?: string;
  grossAmountPaise: number;
  refundedAmountPaise: number;
  commissionBpsApplied: number;
  commissionAmountPaise: number;
  netOwnerAmountPaise: number;
  commissionPolicyVersion: number;
  currency: string;
  paymentProvider: 'RAZORPAY' | 'MANUAL_RECORD';
  providerOrderId?: string;
  providerPaymentId?: string;
  providerEventId?: string;
  status: ProjectPaymentStatus;
  verificationStatus: ProjectPaymentVerificationStatus;
  settlementStatus: ProjectSettlementStatus;
  idempotencyKey: string;
  initiatedAt: string;
  verifiedAt?: string;
  failedAt?: string;
  failureReason?: string;
  disputeReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectCommissionLedgerItem {
  id: string;
  projectId: string;
  projectTitle?: string;
  milestoneId: string;
  milestoneTitle?: string;
  paymentTransactionId: string;
  agreementId?: string;
  payerId: string;
  payeeId: string;
  ownerName?: string;
  entryType: ProjectCommissionLedgerType;
  grossEligibleAmountPaise: number;
  commissionPercentage: number;
  commissionBasisPoints: number;
  commissionAmountPaise: number;
  gstAmountPaise: number;
  gatewayFeePaise: number;
  netOwnerAmountPaise: number;
  currency: string;
  commissionPolicyVersion: number;
  originalLedgerEntryId?: string;
  paymentVerificationReference: string;
  idempotencyKey: string;
  notes?: string;
  createdByActorId: string;
  createdAt: string;
}

export interface ProjectPaymentRefundItem {
  id: string;
  paymentTransactionId: string;
  projectId: string;
  projectTitle?: string;
  milestoneId: string;
  milestoneTitle?: string;
  requestedByUserId: string;
  approvedByAdminId?: string;
  refundAmountPaise: number;
  commissionAdjustmentPaise: number;
  netOwnerAdjustmentPaise: number;
  reason: string;
  refundType: 'FULL' | 'PARTIAL' | 'DISPUTE_REVERSAL';
  status: ProjectRefundStatus;
  providerRefundId?: string;
  failureReason?: string;
  adminNotes?: string;
  processedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InitiateMilestonePaymentResult {
  transaction: ProjectPaymentTransactionItem;
  gatewayCheckoutRequired: boolean;
  gatewayConfigured: boolean;
  razorpayKeyId?: string;
  providerOrderId?: string;
  amountPaise: number;
  currency: string;
  commissionBreakdown: {
    grossPaise: number;
    commissionRatePercent: number;
    commissionRateBps: number;
    commissionPaise: number;
    netOwnerPaise: number;
  };
}

export interface ProjectFinancialSummaryResponse {
  projectId: string;
  commissionDisclosure: ProjectCommissionDisclosureResponse;
  totals: {
    verifiedGrossPaise: number;
    totalCommissionPaise: number;
    totalNetOwnerPaise: number;
    totalRefundedPaise: number;
    reversedCommissionPaise: number;
    manualExternalRecordedPaise: number;
  };
  transactions: ProjectPaymentTransactionItem[];
  ledgerEntries: ProjectCommissionLedgerItem[];
  refunds: ProjectPaymentRefundItem[];
  agreements: ProjectCommissionAgreementItem[];
}
