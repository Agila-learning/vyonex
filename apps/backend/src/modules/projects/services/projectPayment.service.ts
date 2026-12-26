import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  InitiateMilestonePaymentResult,
  PaginatedResponse,
  ProjectCommissionLedgerItem,
  ProjectCommissionLedgerType,
  ProjectFinancialSummaryResponse,
  ProjectMilestoneItem,
  ProjectPaymentRefundItem,
  ProjectPaymentStatus,
  ProjectPaymentTransactionItem,
  ProjectRefundStatus,
} from '@vyonex/shared-types';
import {
  calculateProjectCommissionPaise,
  calculateRefundCommissionAdjustmentPaise,
  rupeesToPaise,
} from '@vyonex/shared-utils';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { getEnv } from '../../../config/env';
import { adminService, AuditActor } from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import { ReferralRegistrationModel } from '../../rewards/models/rewardAchievementsReferralsFraud.model';
import {
  getRazorpayGateway,
  verifyOrderCheckoutSignature,
} from '../../subscriptions/razorpayClient';
import { UserModel } from '../../users/user.model';
import { ProjectModel } from '../models/project.model';
import { ProjectCollaboratorModel } from '../models/projectCollaborator.model';
import { ProjectInvitationModel } from '../models/projectInvitation.model';
import { ProjectCommissionAgreementModel } from '../models/projectCommissionAgreement.model';
import {
  ProjectCommissionLedgerDocument,
  ProjectCommissionLedgerModel,
} from '../models/projectCommissionLedger.model';
import {
  ProjectMilestoneDocument,
  ProjectMilestoneModel,
} from '../models/projectMilestone.model';
import {
  ProjectPaymentRefundDocument,
  ProjectPaymentRefundModel,
} from '../models/projectPaymentRefund.model';
import {
  ProjectPaymentTransactionDocument,
  ProjectPaymentTransactionModel,
} from '../models/projectPaymentTransaction.model';
import { ProjectPaymentWebhookEventModel } from '../models/projectPaymentWebhookEvent.model';
import { projectCommissionService } from './projectCommission.service';

function toTransactionDTO(
  doc: ProjectPaymentTransactionDocument,
  meta?: {
    projectMap?: Map<string, string>;
    milestoneMap?: Map<string, string>;
    userMap?: Map<string, string>;
  },
): ProjectPaymentTransactionItem {
  const pid = doc.projectId.toString();
  const mid = doc.milestoneId.toString();
  const payerId = doc.payerId.toString();
  const payeeId = doc.payeeId.toString();
  return {
    id: doc._id.toString(),
    internalTransactionRef: doc.internalTransactionRef,
    projectId: pid,
    projectTitle: meta?.projectMap?.get(pid),
    milestoneId: mid,
    milestoneTitle: meta?.milestoneMap?.get(mid),
    payerId,
    payerName: meta?.userMap?.get(payerId),
    payeeId,
    payeeName: meta?.userMap?.get(payeeId),
    agreementId: doc.agreementId?.toString(),
    grossAmountPaise: doc.grossAmountPaise,
    refundedAmountPaise: doc.refundedAmountPaise,
    commissionBpsApplied: doc.commissionBpsApplied,
    commissionAmountPaise: doc.commissionAmountPaise,
    netOwnerAmountPaise: doc.netOwnerAmountPaise,
    commissionPolicyVersion: doc.commissionPolicyVersion,
    currency: doc.currency,
    paymentProvider: doc.paymentProvider,
    providerOrderId: doc.providerOrderId,
    providerPaymentId: doc.providerPaymentId,
    providerEventId: doc.providerEventId,
    status: doc.status,
    verificationStatus: doc.verificationStatus,
    settlementStatus: doc.settlementStatus,
    idempotencyKey: doc.idempotencyKey,
    initiatedAt: doc.initiatedAt.toISOString(),
    verifiedAt: doc.verifiedAt?.toISOString(),
    failedAt: doc.failedAt?.toISOString(),
    failureReason: doc.failureReason,
    disputeReason: doc.disputeReason,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toLedgerDTO(
  doc: ProjectCommissionLedgerDocument,
  meta?: {
    projectMap?: Map<string, string>;
    milestoneMap?: Map<string, string>;
    userMap?: Map<string, string>;
  },
): ProjectCommissionLedgerItem {
  const pid = doc.projectId.toString();
  const mid = doc.milestoneId.toString();
  const payeeId = doc.payeeId.toString();
  return {
    id: doc._id.toString(),
    projectId: pid,
    projectTitle: meta?.projectMap?.get(pid),
    milestoneId: mid,
    milestoneTitle: meta?.milestoneMap?.get(mid),
    paymentTransactionId: doc.paymentTransactionId.toString(),
    agreementId: doc.agreementId?.toString(),
    payerId: doc.payerId.toString(),
    payeeId,
    ownerName: meta?.userMap?.get(payeeId),
    entryType: doc.entryType,
    grossEligibleAmountPaise: doc.grossEligibleAmountPaise,
    commissionPercentage: doc.commissionPercentage,
    commissionBasisPoints: doc.commissionBasisPoints,
    commissionAmountPaise: doc.commissionAmountPaise,
    gstAmountPaise: doc.gstAmountPaise,
    gatewayFeePaise: doc.gatewayFeePaise,
    netOwnerAmountPaise: doc.netOwnerAmountPaise,
    currency: doc.currency,
    commissionPolicyVersion: doc.commissionPolicyVersion,
    originalLedgerEntryId: doc.originalLedgerEntryId?.toString(),
    paymentVerificationReference: doc.paymentVerificationReference,
    idempotencyKey: doc.idempotencyKey,
    notes: doc.notes,
    createdByActorId: doc.createdByActorId.toString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

function toRefundDTO(
  doc: ProjectPaymentRefundDocument,
  meta?: { projectMap?: Map<string, string>; milestoneMap?: Map<string, string> },
): ProjectPaymentRefundItem {
  const pid = doc.projectId.toString();
  const mid = doc.milestoneId.toString();
  return {
    id: doc._id.toString(),
    paymentTransactionId: doc.paymentTransactionId.toString(),
    projectId: pid,
    projectTitle: meta?.projectMap?.get(pid),
    milestoneId: mid,
    milestoneTitle: meta?.milestoneMap?.get(mid),
    requestedByUserId: doc.requestedByUserId.toString(),
    approvedByAdminId: doc.approvedByAdminId?.toString(),
    refundAmountPaise: doc.refundAmountPaise,
    commissionAdjustmentPaise: doc.commissionAdjustmentPaise,
    netOwnerAdjustmentPaise: doc.netOwnerAdjustmentPaise,
    reason: doc.reason,
    refundType: doc.refundType,
    status: doc.status,
    providerRefundId: doc.providerRefundId,
    failureReason: doc.failureReason,
    adminNotes: doc.adminNotes,
    processedAt: doc.processedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toMilestoneDTO(doc: ProjectMilestoneDocument, assigneeName?: string): ProjectMilestoneItem {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    title: doc.title,
    description: doc.description,
    amount: doc.amount,
    currency: doc.currency,
    dueDate: doc.dueDate?.toISOString(),
    assignedMemberId: doc.assignedMemberId?.toString(),
    assignedMemberName: assigneeName,
    deliverables: doc.deliverables,
    submissionNotes: doc.submissionNotes,
    status: doc.status,
    approvalNotes: doc.approvalNotes,
    paymentProvider: doc.paymentProvider,
    paymentTrackingStatus: doc.paymentTrackingStatus,
    externalPaymentRef: doc.externalPaymentRef,
    verifiedTransactionId: doc.verifiedTransactionId?.toString(),
    paidAmountPaise: doc.paidAmountPaise,
    commissionAmountPaise: doc.commissionAmountPaise,
    netOwnerAmountPaise: doc.netOwnerAmountPaise,
    approvedAt: doc.approvedAt?.toISOString(),
    paidRecordedAt: doc.paidRecordedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function resolveMetadataMaps(params: {
  projectIds: string[];
  milestoneIds: string[];
  userIds: string[];
}) {
  const uniqueProj = Array.from(new Set(params.projectIds.filter(Boolean)));
  const uniqueMs = Array.from(new Set(params.milestoneIds.filter(Boolean)));
  const uniqueUsers = Array.from(new Set(params.userIds.filter(Boolean)));

  const [projects, milestones, users] = await Promise.all([
    uniqueProj.length ? ProjectModel.find({ _id: { $in: uniqueProj } }).select('title').lean() : [],
    uniqueMs.length
      ? ProjectMilestoneModel.find({ _id: { $in: uniqueMs } }).select('title').lean()
      : [],
    uniqueUsers.length
      ? UserModel.find({ _id: { $in: uniqueUsers } }).select('fullName').lean()
      : [],
  ]);

  return {
    projectMap: new Map(projects.map((p) => [p._id.toString(), p.title])),
    milestoneMap: new Map(milestones.map((m) => [m._id.toString(), m.title])),
    userMap: new Map(users.map((u) => [u._id.toString(), u.fullName])),
  };
}

async function finalizeVerifiedPaymentTransaction(params: {
  tx: ProjectPaymentTransactionDocument;
  milestone: ProjectMilestoneDocument;
  providerPaymentId: string;
  verificationStatus: 'SIGNATURE_VERIFIED' | 'WEBHOOK_VERIFIED';
  providerEventId?: string;
  actorId: string;
}): Promise<{
  tx: ProjectPaymentTransactionDocument;
  ledger: ProjectCommissionLedgerDocument;
  milestone: ProjectMilestoneDocument;
}> {
  const { tx, milestone } = params;
  const calc = calculateProjectCommissionPaise(tx.grossAmountPaise, tx.commissionBpsApplied);

  if (tx.status !== 'VERIFIED') {
    tx.status = 'VERIFIED';
    tx.verificationStatus = params.verificationStatus;
    tx.providerPaymentId = params.providerPaymentId;
    if (params.providerEventId) tx.providerEventId = params.providerEventId;
    tx.commissionAmountPaise = calc.commissionPaise;
    tx.netOwnerAmountPaise = calc.netOwnerPaise;
    tx.verifiedAt = tx.verifiedAt ?? new Date();
    tx.settlementStatus = 'SETTLEMENT_PENDING_MANUAL_OR_ROUTE';
    await tx.save();
  }

  // Idempotent append-only commission ledger creation
  const chargeIdemKey = `ledger-charge:${tx._id.toString()}`;
  let ledger = await ProjectCommissionLedgerModel.findOne({ idempotencyKey: chargeIdemKey });
  if (!ledger) {
    try {
      ledger = await ProjectCommissionLedgerModel.create({
        projectId: tx.projectId,
        milestoneId: tx.milestoneId,
        paymentTransactionId: tx._id,
        agreementId: tx.agreementId,
        payerId: tx.payerId,
        payeeId: tx.payeeId,
        entryType: 'COMMISSION_CHARGE',
        grossEligibleAmountPaise: calc.grossPaise,
        commissionPercentage: Number((calc.commissionBps / 100).toFixed(2)),
        commissionBasisPoints: calc.commissionBps,
        commissionAmountPaise: calc.commissionPaise,
        gstAmountPaise: 0,
        gatewayFeePaise: 0,
        netOwnerAmountPaise: calc.netOwnerPaise,
        currency: tx.currency,
        commissionPolicyVersion: tx.commissionPolicyVersion,
        paymentVerificationReference: params.providerPaymentId,
        idempotencyKey: chargeIdemKey,
        notes: `Verified Razorpay milestone payment (${calc.commissionBps} bps commission)`,
        createdByActorId: new mongoose.Types.ObjectId(params.actorId),
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        ledger = (await ProjectCommissionLedgerModel.findOne({ idempotencyKey: chargeIdemKey }))!;
      } else {
        throw err;
      }
    }
  }

  milestone.status = 'PAID';
  milestone.paymentProvider = 'RAZORPAY';
  milestone.paymentTrackingStatus = 'VERIFIED';
  milestone.externalPaymentRef = params.providerPaymentId;
  milestone.verifiedTransactionId = tx._id;
  milestone.paidAmountPaise = calc.grossPaise;
  milestone.commissionAmountPaise = calc.commissionPaise;
  milestone.netOwnerAmountPaise = calc.netOwnerPaise;
  milestone.paidRecordedAt = milestone.paidRecordedAt ?? tx.verifiedAt ?? new Date();
  await milestone.save();

  // Trigger verified owner/collaborator royalty rewards + client referral conversion check
  const payeeIdStr = tx.payeeId.toString();
  const payerIdStr = tx.payerId.toString();
  const proj = await ProjectModel.findById(tx.projectId).select('title').lean();

  await notificationService.notify({
    recipientId: payeeIdStr,
    actorId: payerIdStr,
    type: 'MILESTONE_PAYMENT_VERIFIED',
    title: 'Verified Milestone Payment Received',
    message: `₹${(calc.grossPaise / 100).toFixed(2)} verified for "${milestone.title}" (${proj?.title ?? 'Project'}). Platform commission (${(calc.commissionBps / 100).toFixed(2)}%): ₹${(calc.commissionPaise / 100).toFixed(2)} · Net owner share: ₹${(calc.netOwnerPaise / 100).toFixed(2)}.`,
    entityType: 'MILESTONE',
    entityId: milestone._id.toString(),
    idempotencyKey: `ms-paid-notif:${tx._id.toString()}`,
  });

  if (payeeIdStr !== payerIdStr) {
    await rewardPointsService
      .awardActivityPoints({
        userId: payeeIdStr,
        activitySource: 'ELIGIBLE_PROJECT_CONTRIBUTION',
        entityType: 'PROJECT_PAYMENT_TRANSACTION',
        entityId: tx._id.toString(),
        claimKey: `proj-contrib:${tx._id.toString()}`,
        description: `Verified milestone contribution settled on "${milestone.title}"`,
      })
      .catch(() => {});

    // Verified business introduction reward if payee joined via accepted invitation on this project
    const acceptedIntro = await ProjectInvitationModel.findOne({
      projectId: tx.projectId,
      inviteeId: tx.payeeId,
      status: 'ACCEPTED',
    }).lean();
    if (acceptedIntro) {
      await rewardPointsService
        .awardActivityPoints({
          userId: acceptedIntro.inviterId.toString(),
          activitySource: 'VERIFIED_BUSINESS_INTRODUCTION',
          entityType: 'PROJECT_PAYMENT_TRANSACTION',
          entityId: tx._id.toString(),
          claimKey: `biz-intro:${tx.projectId.toString()}:${tx.payeeId.toString()}`,
          description: `Verified business introduction led to milestone settlement on "${proj?.title ?? 'Project'}"`,
        })
        .catch(() => {});
    }

    // Verified client referral reward if payer was referred on VYONEX
    const payerReferral = await ReferralRegistrationModel.findOne({
      referredUserId: tx.payerId,
      status: { $nin: ['REJECTED', 'FLAGGED_FRAUD'] },
    }).lean();
    if (payerReferral) {
      await rewardPointsService
        .awardActivityPoints({
          userId: payerReferral.referrerUserId.toString(),
          activitySource: 'CLIENT_REFERRAL_QUALIFIED',
          entityType: 'PROJECT_PAYMENT_TRANSACTION',
          entityId: tx._id.toString(),
          claimKey: `client-ref:${tx.payerId.toString()}`,
          description: `Referred client completed a verified milestone payment on "${proj?.title ?? 'Project'}"`,
        })
        .catch(() => {});
    }
  }

  return { tx, ledger, milestone };
}

async function recordReversalLedgerEntry(params: {
  tx: ProjectPaymentTransactionDocument;
  entryType: Extract<ProjectCommissionLedgerType, 'PARTIAL_REFUND_REVERSAL' | 'FULL_REFUND_REVERSAL' | 'DISPUTE_REVERSAL'>;
  grossReversalPaise: number;
  commissionReversalPaise: number;
  netOwnerReversalPaise: number;
  idempotencyKey: string;
  verificationReference: string;
  notes: string;
  actorId: string;
}): Promise<ProjectCommissionLedgerDocument> {
  const existing = await ProjectCommissionLedgerModel.findOne({ idempotencyKey: params.idempotencyKey });
  if (existing) return existing;

  const originalCharge = await ProjectCommissionLedgerModel.findOne({
    paymentTransactionId: params.tx._id,
    entryType: 'COMMISSION_CHARGE',
  }).select('_id');

  try {
    return await ProjectCommissionLedgerModel.create({
      projectId: params.tx.projectId,
      milestoneId: params.tx.milestoneId,
      paymentTransactionId: params.tx._id,
      agreementId: params.tx.agreementId,
      payerId: params.tx.payerId,
      payeeId: params.tx.payeeId,
      entryType: params.entryType,
      grossEligibleAmountPaise: -Math.abs(params.grossReversalPaise),
      commissionPercentage: Number((params.tx.commissionBpsApplied / 100).toFixed(2)),
      commissionBasisPoints: params.tx.commissionBpsApplied,
      commissionAmountPaise: -Math.abs(params.commissionReversalPaise),
      gstAmountPaise: 0,
      gatewayFeePaise: 0,
      netOwnerAmountPaise: -Math.abs(params.netOwnerReversalPaise),
      currency: params.tx.currency,
      commissionPolicyVersion: params.tx.commissionPolicyVersion,
      originalLedgerEntryId: originalCharge?._id,
      paymentVerificationReference: params.verificationReference,
      idempotencyKey: params.idempotencyKey,
      notes: params.notes,
      createdByActorId: new mongoose.Types.ObjectId(params.actorId),
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
      return (await ProjectCommissionLedgerModel.findOne({ idempotencyKey: params.idempotencyKey }))!;
    }
    throw err;
  }
}

export const projectPaymentService = {
  async initiateMilestonePayment(params: {
    projectId: string;
    milestoneId: string;
    payerUserId: string;
    idempotencyKey: string;
  }): Promise<InitiateMilestonePaymentResult> {
    // Check idempotency key first before creating duplicate orders
    const existingTx = await ProjectPaymentTransactionModel.findOne({
      idempotencyKey: params.idempotencyKey,
    });
    if (existingTx) {
      const env = getEnv();
      const calc = calculateProjectCommissionPaise(
        existingTx.grossAmountPaise,
        existingTx.commissionBpsApplied,
      );
      return {
        transaction: toTransactionDTO(existingTx),
        gatewayCheckoutRequired: true,
        gatewayConfigured: Boolean(env.RAZORPAY_KEY_ID),
        razorpayKeyId: env.RAZORPAY_KEY_ID || undefined,
        providerOrderId: existingTx.providerOrderId,
        amountPaise: existingTx.grossAmountPaise,
        currency: existingTx.currency,
        commissionBreakdown: {
          grossPaise: calc.grossPaise,
          commissionRatePercent: Number((calc.commissionBps / 100).toFixed(2)),
          commissionRateBps: calc.commissionBps,
          commissionPaise: calc.commissionPaise,
          netOwnerPaise: calc.netOwnerPaise,
        },
      };
    }

    const project = await ProjectModel.findById(params.projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const membership = await ProjectCollaboratorModel.findOne({
      projectId: project._id,
      userId: params.payerUserId,
    });
    const isOwner = project.ownerId.toString() === params.payerUserId;
    if (!isOwner && !membership) {
      throw new ForbiddenError(
        'Only authorized project members can initiate milestone payments',
        'FORBIDDEN',
      );
    }

    const milestone = await ProjectMilestoneModel.findOne({
      _id: params.milestoneId,
      projectId: project._id,
    });
    if (!milestone) {
      throw new NotFoundError('Milestone not found', 'MILESTONE_NOT_FOUND');
    }
    if (milestone.status !== 'APPROVED') {
      throw new BadRequestError(
        `Milestone must be APPROVED before payment initiation (current status: ${milestone.status})`,
        'MILESTONE_NOT_APPROVED',
      );
    }

    const grossPaise = rupeesToPaise(milestone.amount);
    if (grossPaise < 100) {
      throw new BadRequestError(
        'Milestone amount must be at least ₹1 (100 paise) for verified gateway payment',
        'INVALID_MILESTONE_AMOUNT',
      );
    }

    // Check accepted commission agreement on project
    const agreement = await ProjectCommissionAgreementModel.findOne({
      projectId: project._id,
      status: 'ACTIVE',
    }).sort({ agreementVersion: -1, createdAt: -1 });
    if (!agreement) {
      throw new BadRequestError(
        'Accept the project commission disclosure agreement before initiating a verified milestone payment',
        'COMMISSION_AGREEMENT_REQUIRED',
      );
    }

    const payeeId = milestone.assignedMemberId ?? project.ownerId;
    const calc = calculateProjectCommissionPaise(grossPaise, agreement.commissionRateBps);
    const internalRef = `VX-PJT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const order = await getRazorpayGateway().createOrder({
      amountPaise: grossPaise,
      currency: 'INR',
      receipt: internalRef.slice(0, 40),
      notes: {
        vyonexScope: 'PROJECT_MILESTONE',
        projectId: project._id.toString(),
        milestoneId: milestone._id.toString(),
        payerId: params.payerUserId,
        payeeId: payeeId.toString(),
      },
    });

    const tx = await ProjectPaymentTransactionModel.create({
      internalTransactionRef: internalRef,
      projectId: project._id,
      milestoneId: milestone._id,
      payerId: params.payerUserId,
      payeeId,
      agreementId: agreement._id,
      grossAmountPaise: grossPaise,
      refundedAmountPaise: 0,
      commissionBpsApplied: agreement.commissionRateBps,
      commissionAmountPaise: calc.commissionPaise,
      netOwnerAmountPaise: calc.netOwnerPaise,
      commissionPolicyVersion: agreement.agreementVersion,
      currency: 'INR',
      paymentProvider: 'RAZORPAY',
      providerOrderId: order.id,
      status: 'PROCESSING',
      verificationStatus: 'UNVERIFIED',
      settlementStatus: 'SETTLEMENT_PENDING_MANUAL_OR_ROUTE',
      idempotencyKey: params.idempotencyKey,
      initiatedAt: new Date(),
    });

    milestone.paymentProvider = 'RAZORPAY';
    milestone.paymentTrackingStatus = 'PROCESSING';
    await milestone.save();

    const env = getEnv();
    return {
      transaction: toTransactionDTO(tx),
      gatewayCheckoutRequired: true,
      gatewayConfigured: Boolean(env.RAZORPAY_KEY_ID),
      razorpayKeyId: env.RAZORPAY_KEY_ID || undefined,
      providerOrderId: order.id,
      amountPaise: grossPaise,
      currency: 'INR',
      commissionBreakdown: {
        grossPaise: calc.grossPaise,
        commissionRatePercent: Number((calc.commissionBps / 100).toFixed(2)),
        commissionRateBps: calc.commissionBps,
        commissionPaise: calc.commissionPaise,
        netOwnerPaise: calc.netOwnerPaise,
      },
    };
  },

  async verifyMilestonePaymentCheckout(params: {
    projectId: string;
    milestoneId: string;
    payerUserId: string;
    paymentTransactionId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<{
    transaction: ProjectPaymentTransactionItem;
    ledgerEntry: ProjectCommissionLedgerItem;
    milestone: ProjectMilestoneItem;
  }> {
    const tx = await ProjectPaymentTransactionModel.findOne({
      _id: params.paymentTransactionId,
      projectId: params.projectId,
      milestoneId: params.milestoneId,
    });
    if (!tx) {
      throw new NotFoundError('Payment transaction not found', 'PAYMENT_TRANSACTION_NOT_FOUND');
    }
    if (tx.payerId.toString() !== params.payerUserId) {
      throw new ForbiddenError('Not authorized to verify this payment transaction', 'FORBIDDEN');
    }
    if (tx.paymentProvider === 'MANUAL_RECORD') {
      throw new BadRequestError(
        'Manual external references cannot be converted into verified Razorpay settlements',
        'MANUAL_PAYMENT_NOT_GATEWAY_VERIFIABLE',
      );
    }
    if (tx.providerOrderId !== params.razorpayOrderId) {
      throw new BadRequestError('Order ID mismatch on payment verification', 'ORDER_MISMATCH');
    }

    const sigValid = verifyOrderCheckoutSignature({
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId,
      razorpaySignature: params.razorpaySignature,
    });
    if (!sigValid) {
      tx.status = 'FAILED';
      tx.verificationStatus = 'FAILED';
      tx.failedAt = new Date();
      tx.failureReason = 'Invalid Razorpay payment signature';
      await tx.save();
      throw new BadRequestError('Invalid Razorpay checkout signature', 'INVALID_PAYMENT_SIGNATURE');
    }

    // Cross-check authoritative payment state directly with Razorpay
    const gwPay = await getRazorpayGateway().fetchPayment(params.razorpayPaymentId);
    if (gwPay.status !== 'captured') {
      throw new BadRequestError(
        `Payment is not captured at provider (status: ${gwPay.status})`,
        'PAYMENT_NOT_CAPTURED',
      );
    }
    if (gwPay.amount !== tx.grossAmountPaise || gwPay.currency !== tx.currency) {
      throw new BadRequestError(
        'Provider captured amount or currency does not match transaction record',
        'AMOUNT_MISMATCH',
      );
    }

    const milestone = await ProjectMilestoneModel.findById(tx.milestoneId);
    if (!milestone) {
      throw new NotFoundError('Milestone not found', 'MILESTONE_NOT_FOUND');
    }

    const finalized = await finalizeVerifiedPaymentTransaction({
      tx,
      milestone,
      providerPaymentId: params.razorpayPaymentId,
      verificationStatus: 'SIGNATURE_VERIFIED',
      actorId: params.payerUserId,
    });

    return {
      transaction: toTransactionDTO(finalized.tx),
      ledgerEntry: toLedgerDTO(finalized.ledger),
      milestone: toMilestoneDTO(finalized.milestone),
    };
  },

  async processProjectWebhookEvent(params: {
    eventId: string;
    eventName: string;
    eventCreatedAt: Date;
    orderId?: string;
    paymentEntity?: {
      id: string;
      order_id?: string;
      amount: number;
      currency?: string;
      status?: string;
      error_description?: string;
    };
    refundEntity?: {
      id: string;
      payment_id: string;
      amount: number;
      status?: string;
    };
    disputeEntity?: {
      id?: string;
      payment_id?: string;
      amount?: number;
      status?: string;
      reason_description?: string;
    };
  }): Promise<{
    handledAsProjectEvent: boolean;
    status: 'PROCESSED' | 'IGNORED_DUPLICATE' | 'NOT_PROJECT_EVENT';
  }> {
    const orderId = params.orderId ?? params.paymentEntity?.order_id;
    const payId = params.paymentEntity?.id ?? params.refundEntity?.payment_id ?? params.disputeEntity?.payment_id;

    let tx = orderId
      ? await ProjectPaymentTransactionModel.findOne({ providerOrderId: orderId })
      : null;
    if (!tx && payId) {
      tx = await ProjectPaymentTransactionModel.findOne({ providerPaymentId: payId });
    }
    if (!tx) {
      return { handledAsProjectEvent: false, status: 'NOT_PROJECT_EVENT' };
    }

    let webhookDoc;
    try {
      webhookDoc = await ProjectPaymentWebhookEventModel.create({
        eventId: params.eventId,
        eventName: params.eventName,
        provider: 'RAZORPAY',
        providerOrderId: orderId,
        providerPaymentId: payId,
        providerRefundId: params.refundEntity?.id,
        eventCreatedAt: params.eventCreatedAt,
        processingStatus: 'RECEIVED',
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return { handledAsProjectEvent: true, status: 'IGNORED_DUPLICATE' };
      }
      throw err;
    }

    try {
      const milestone = await ProjectMilestoneModel.findById(tx.milestoneId);

      if (
        (params.eventName === 'payment.captured' || params.eventName === 'order.paid') &&
        params.paymentEntity &&
        milestone
      ) {
        if (params.paymentEntity.amount !== tx.grossAmountPaise) {
          throw new BadRequestError('Webhook captured amount mismatch', 'AMOUNT_MISMATCH');
        }
        await finalizeVerifiedPaymentTransaction({
          tx,
          milestone,
          providerPaymentId: params.paymentEntity.id,
          verificationStatus: 'WEBHOOK_VERIFIED',
          providerEventId: params.eventId,
          actorId: tx.payerId.toString(),
        });
      } else if (params.eventName === 'payment.failed') {
        if (tx.status !== 'VERIFIED') {
          tx.status = 'FAILED';
          tx.verificationStatus = 'FAILED';
          tx.failedAt = new Date();
          tx.failureReason = params.paymentEntity?.error_description ?? 'Payment failed at provider';
          await tx.save();
          if (milestone && milestone.paymentTrackingStatus === 'PROCESSING') {
            milestone.paymentTrackingStatus = 'FAILED';
            await milestone.save();
          }
        }
      } else if (params.eventName === 'refund.processed' && params.refundEntity && milestone) {
        await this.applyProviderConfirmedRefund({
          tx,
          milestone,
          providerRefundId: params.refundEntity.id,
          refundAmountPaise: params.refundEntity.amount,
          actorId: tx.payeeId.toString(),
        });
      } else if (params.eventName === 'refund.failed' && params.refundEntity) {
        await ProjectPaymentRefundModel.updateOne(
          {
            paymentTransactionId: tx._id,
            $or: [{ providerRefundId: params.refundEntity.id }, { status: 'PROCESSING' }],
          },
          {
            $set: {
              status: 'FAILED',
              failureReason: 'Refund failed at payment provider',
            },
          },
        );
      } else if (
        (params.eventName === 'payment.dispute.created' ||
          params.eventName === 'payment.dispute.lost') &&
        params.disputeEntity
      ) {
        tx.status = params.eventName === 'payment.dispute.lost' ? 'REVERSED' : 'DISPUTED';
        tx.disputeReason =
          params.disputeEntity.reason_description ?? `Razorpay dispute event: ${params.eventName}`;
        await tx.save();

        if (params.eventName === 'payment.dispute.lost') {
          const calc = calculateRefundCommissionAdjustmentPaise({
            originalGrossPaise: tx.grossAmountPaise,
            originalCommissionPaise: tx.commissionAmountPaise,
            previouslyRefundedPaise: tx.refundedAmountPaise,
            previouslyReversedCommissionPaise: 0,
            refundAmountPaise: tx.grossAmountPaise - tx.refundedAmountPaise,
            commissionBps: tx.commissionBpsApplied,
          });
          await recordReversalLedgerEntry({
            tx,
            entryType: 'DISPUTE_REVERSAL',
            grossReversalPaise: calc.refundAmountPaise,
            commissionReversalPaise: calc.commissionAdjustmentPaise,
            netOwnerReversalPaise: calc.netOwnerAdjustmentPaise,
            idempotencyKey: `ledger-dispute:${tx._id.toString()}:${params.disputeEntity.id || params.eventId}`,
            verificationReference: params.disputeEntity.id || params.eventId,
            notes: `Chargeback / dispute lost reversal (${tx.disputeReason})`,
            actorId: tx.payeeId.toString(),
          });
          if (milestone) {
            milestone.paymentTrackingStatus = 'REVERSED';
            await milestone.save();
          }
          await rewardPointsService
            .reverseActivityPointsForEntity({
              entityType: 'PROJECT_PAYMENT_TRANSACTION',
              entityId: tx._id.toString(),
              reason: 'Project payment dispute lost reversal',
            })
            .catch(() => {});
        }
      }

      webhookDoc.processingStatus = 'PROCESSED';
      await webhookDoc.save();
      return { handledAsProjectEvent: true, status: 'PROCESSED' };
    } catch (err) {
      webhookDoc.processingStatus = 'FAILED';
      webhookDoc.errorMessage = err instanceof Error ? err.message : String(err);
      await webhookDoc.save();
      throw err;
    }
  },

  async requestRefund(params: {
    projectId: string;
    milestoneId: string;
    requesterUserId: string;
    paymentTransactionId: string;
    refundAmountPaise: number;
    reason: string;
    idempotencyKey?: string;
  }): Promise<ProjectPaymentRefundItem> {
    const tx = await ProjectPaymentTransactionModel.findOne({
      _id: params.paymentTransactionId,
      projectId: params.projectId,
      milestoneId: params.milestoneId,
    });
    if (!tx) throw new NotFoundError('Payment transaction not found', 'PAYMENT_TRANSACTION_NOT_FOUND');

    const project = await ProjectModel.findById(tx.projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    const isPayerOrPayee =
      tx.payerId.toString() === params.requesterUserId ||
      tx.payeeId.toString() === params.requesterUserId ||
      project.ownerId.toString() === params.requesterUserId;
    if (!isPayerOrPayee) {
      throw new ForbiddenError('Not authorized to request a refund for this milestone', 'FORBIDDEN');
    }

    const idemKey =
      params.idempotencyKey?.trim() ||
      `req-ref:${tx._id.toString()}:${params.requesterUserId}:${params.refundAmountPaise}:${Date.now()}`;
    const existingByIdem = await ProjectPaymentRefundModel.findOne({ idempotencyKey: idemKey });
    if (existingByIdem) return toRefundDTO(existingByIdem);

    // Block concurrent duplicate pending refunds on the same transaction
    const openPending = await ProjectPaymentRefundModel.findOne({
      paymentTransactionId: tx._id,
      status: { $in: ['REQUESTED', 'APPROVED', 'PROCESSING'] },
    });
    if (openPending) {
      throw new ConflictError(
        'A refund request for this payment is already pending or processing',
        'REFUND_ALREADY_IN_PROGRESS',
      );
    }

    if (!['VERIFIED', 'PARTIALLY_REFUNDED'].includes(tx.status)) {
      throw new BadRequestError(
        `Cannot request refund when payment status is ${tx.status}`,
        'REFUND_NOT_ELIGIBLE',
      );
    }

    const ledgerReversals = await ProjectCommissionLedgerModel.find({
      paymentTransactionId: tx._id,
      entryType: { $in: ['PARTIAL_REFUND_REVERSAL', 'FULL_REFUND_REVERSAL'] },
    }).lean();
    const prevReversedCommission = ledgerReversals.reduce(
      (sum, row) => sum + Math.abs(row.commissionAmountPaise),
      0,
    );

    const remainingGross = Math.max(0, tx.grossAmountPaise - tx.refundedAmountPaise);
    if (params.refundAmountPaise > remainingGross) {
      throw new BadRequestError(
        `Requested refund (${params.refundAmountPaise} paise) exceeds remaining refundable amount (${remainingGross} paise)`,
        'REFUND_EXCEEDS_PAYMENT',
      );
    }

    const calc = calculateRefundCommissionAdjustmentPaise({
      originalGrossPaise: tx.grossAmountPaise,
      originalCommissionPaise: tx.commissionAmountPaise,
      previouslyRefundedPaise: tx.refundedAmountPaise,
      previouslyReversedCommissionPaise: prevReversedCommission,
      refundAmountPaise: params.refundAmountPaise,
      commissionBps: tx.commissionBpsApplied,
    });

    const refundDoc = await ProjectPaymentRefundModel.create({
      paymentTransactionId: tx._id,
      projectId: tx.projectId,
      milestoneId: tx.milestoneId,
      requestedByUserId: params.requesterUserId,
      refundAmountPaise: calc.refundAmountPaise,
      commissionAdjustmentPaise: calc.commissionAdjustmentPaise,
      netOwnerAdjustmentPaise: calc.netOwnerAdjustmentPaise,
      reason: params.reason,
      refundType: calc.isFullRefund ? 'FULL' : 'PARTIAL',
      status: 'REQUESTED',
      idempotencyKey: idemKey,
    });

    tx.status = 'REFUND_PENDING';
    tx.refundRefs.push(refundDoc._id);
    await tx.save();

    await ProjectMilestoneModel.updateOne(
      { _id: tx.milestoneId },
      { $set: { paymentTrackingStatus: 'REFUND_PENDING' } },
    );

    return toRefundDTO(refundDoc);
  },

  async applyProviderConfirmedRefund(params: {
    tx: ProjectPaymentTransactionDocument;
    milestone: ProjectMilestoneDocument;
    providerRefundId: string;
    refundAmountPaise: number;
    actorId: string;
    existingRefundDoc?: ProjectPaymentRefundDocument | null;
  }): Promise<{
    refund: ProjectPaymentRefundDocument;
    ledgerEntry: ProjectCommissionLedgerDocument;
  }> {
    const { tx, milestone } = params;

    let refundDoc =
      params.existingRefundDoc ??
      (await ProjectPaymentRefundModel.findOne({ providerRefundId: params.providerRefundId })) ??
      (await ProjectPaymentRefundModel.findOne({
        paymentTransactionId: tx._id,
        status: { $in: ['REQUESTED', 'APPROVED', 'PROCESSING'] },
      }));

    const ledgerReversals = await ProjectCommissionLedgerModel.find({
      paymentTransactionId: tx._id,
      entryType: { $in: ['PARTIAL_REFUND_REVERSAL', 'FULL_REFUND_REVERSAL'] },
    }).lean();
    const prevReversedCommission = ledgerReversals.reduce(
      (sum, row) => sum + Math.abs(row.commissionAmountPaise),
      0,
    );

    const calc = calculateRefundCommissionAdjustmentPaise({
      originalGrossPaise: tx.grossAmountPaise,
      originalCommissionPaise: tx.commissionAmountPaise,
      previouslyRefundedPaise: tx.refundedAmountPaise,
      previouslyReversedCommissionPaise: prevReversedCommission,
      refundAmountPaise: params.refundAmountPaise,
      commissionBps: tx.commissionBpsApplied,
    });

    if (!refundDoc) {
      refundDoc = await ProjectPaymentRefundModel.create({
        paymentTransactionId: tx._id,
        projectId: tx.projectId,
        milestoneId: tx.milestoneId,
        requestedByUserId: tx.payerId,
        refundAmountPaise: calc.refundAmountPaise,
        commissionAdjustmentPaise: calc.commissionAdjustmentPaise,
        netOwnerAdjustmentPaise: calc.netOwnerAdjustmentPaise,
        reason: 'Provider-confirmed refund',
        refundType: calc.isFullRefund ? 'FULL' : 'PARTIAL',
        status: 'COMPLETED',
        providerRefundId: params.providerRefundId,
        idempotencyKey: `prov-ref:${params.providerRefundId}`,
        processedAt: new Date(),
      });
    } else if (refundDoc.status !== 'COMPLETED') {
      refundDoc.status = 'COMPLETED';
      refundDoc.providerRefundId = params.providerRefundId;
      refundDoc.processedAt = new Date();
      refundDoc.refundAmountPaise = calc.refundAmountPaise;
      refundDoc.commissionAdjustmentPaise = calc.commissionAdjustmentPaise;
      refundDoc.netOwnerAdjustmentPaise = calc.netOwnerAdjustmentPaise;
      await refundDoc.save();
    }

    const ledgerEntry = await recordReversalLedgerEntry({
      tx,
      entryType: calc.isFullRefund ? 'FULL_REFUND_REVERSAL' : 'PARTIAL_REFUND_REVERSAL',
      grossReversalPaise: calc.refundAmountPaise,
      commissionReversalPaise: calc.commissionAdjustmentPaise,
      netOwnerReversalPaise: calc.netOwnerAdjustmentPaise,
      idempotencyKey: `ledger-refund:${refundDoc._id.toString()}`,
      verificationReference: params.providerRefundId,
      notes: `${calc.isFullRefund ? 'Full' : 'Partial'} refund confirmed (${params.providerRefundId})`,
      actorId: params.actorId,
    });

    const totalRefunded = Math.min(tx.grossAmountPaise, tx.refundedAmountPaise + calc.refundAmountPaise);
    tx.refundedAmountPaise = totalRefunded;
    tx.status = totalRefunded >= tx.grossAmountPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    await tx.save();

    milestone.paymentTrackingStatus =
      totalRefunded >= tx.grossAmountPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    await milestone.save();

    if (totalRefunded >= tx.grossAmountPaise) {
      await rewardPointsService
        .reverseActivityPointsForEntity({
          entityType: 'PROJECT_PAYMENT_TRANSACTION',
          entityId: tx._id.toString(),
          reason: `Milestone payment fully refunded (${params.providerRefundId})`,
        })
        .catch(() => {});
    }

    return { refund: refundDoc, ledgerEntry };
  },

  async adminReviewRefund(
    refundId: string,
    actor: AuditActor,
    input: { action: 'APPROVE' | 'REJECT'; adminNotes: string },
  ): Promise<ProjectPaymentRefundItem> {
    const refund = await ProjectPaymentRefundModel.findById(refundId);
    if (!refund) throw new NotFoundError('Refund request not found', 'REFUND_NOT_FOUND');

    if (refund.status === 'COMPLETED' || refund.status === 'REJECTED') {
      throw new ConflictError(`Refund is already ${refund.status}`, 'REFUND_ALREADY_FINALIZED');
    }

    const tx = await ProjectPaymentTransactionModel.findById(refund.paymentTransactionId);
    const milestone = await ProjectMilestoneModel.findById(refund.milestoneId);
    if (!tx || !milestone) {
      throw new NotFoundError('Related transaction or milestone not found', 'NOT_FOUND');
    }

    refund.approvedByAdminId = actor.userId as unknown as typeof refund.approvedByAdminId;
    refund.adminNotes = input.adminNotes;

    if (input.action === 'REJECT') {
      refund.status = 'REJECTED';
      await refund.save();

      tx.status = tx.refundedAmountPaise > 0 ? 'PARTIALLY_REFUNDED' : 'VERIFIED';
      await tx.save();
      milestone.paymentTrackingStatus =
        tx.refundedAmountPaise > 0 ? 'PARTIALLY_REFUNDED' : 'VERIFIED';
      await milestone.save();

      await adminService.recordAuditLog({
        actor,
        action: 'PROJECT_PAYMENT_REFUND_REJECTED',
        targetType: 'PROJECT_PAYMENT_REFUND',
        targetId: refund._id.toString(),
        metadata: { notes: input.adminNotes },
      });

      return toRefundDTO(refund);
    }

    if (!tx.providerPaymentId) {
      throw new AppError({
        message: 'Verified provider payment ID is missing for refund execution',
        statusCode: 400,
        code: 'MISSING_PROVIDER_PAYMENT_ID',
      });
    }

    refund.status = 'APPROVED';
    await refund.save();

    try {
      const gwRefund = await getRazorpayGateway().createRefund({
        paymentId: tx.providerPaymentId,
        amountPaise: refund.refundAmountPaise,
        notes: {
          vyonexScope: 'PROJECT_MILESTONE_REFUND',
          refundId: refund._id.toString(),
          projectId: tx.projectId.toString(),
        },
      });

      refund.providerRefundId = gwRefund.id;
      if (gwRefund.status === 'processed') {
        await this.applyProviderConfirmedRefund({
          tx,
          milestone,
          providerRefundId: gwRefund.id,
          refundAmountPaise: gwRefund.amount || refund.refundAmountPaise,
          actorId: actor.userId,
          existingRefundDoc: refund,
        });
      } else {
        // Provider accepted refund asynchronously; wait for refund.processed webhook before marking COMPLETED
        refund.status = 'PROCESSING';
        await refund.save();
      }
    } catch (err) {
      refund.status = 'FAILED';
      refund.failureReason = err instanceof Error ? err.message : 'Refund call failed';
      await refund.save();
      throw err;
    }

    await adminService.recordAuditLog({
      actor,
      action: 'PROJECT_PAYMENT_REFUND_APPROVED',
      targetType: 'PROJECT_PAYMENT_REFUND',
      targetId: refund._id.toString(),
      metadata: {
        refundAmountPaise: refund.refundAmountPaise,
        providerRefundId: refund.providerRefundId,
        status: refund.status,
      },
    });

    const refreshed = (await ProjectPaymentRefundModel.findById(refund._id))!;
    return toRefundDTO(refreshed);
  },

  async getProjectFinancialSummary(
    projectId: string,
    requesterUserId: string,
  ): Promise<ProjectFinancialSummaryResponse> {
    const project = await ProjectModel.findById(projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const isOwner = project.ownerId.toString() === requesterUserId;
    const isMember = Boolean(
      await ProjectCollaboratorModel.exists({ projectId: project._id, userId: requesterUserId }),
    );
    if (!isOwner && !isMember) {
      throw new ForbiddenError(
        'Only authorized project members can view project financial records',
        'FORBIDDEN',
      );
    }

    const [disclosure, txs, ledgers, refunds, agreements, manualMilestones] = await Promise.all([
      projectCommissionService.getProjectCommissionDisclosure(projectId, requesterUserId),
      ProjectPaymentTransactionModel.find({ projectId: project._id }).sort({ createdAt: -1 }),
      ProjectCommissionLedgerModel.find({ projectId: project._id }).sort({ createdAt: -1 }),
      ProjectPaymentRefundModel.find({ projectId: project._id }).sort({ createdAt: -1 }),
      projectCommissionService.listProjectAgreements(projectId, requesterUserId),
      ProjectMilestoneModel.find({
        projectId: project._id,
        status: 'PAID',
        paymentProvider: 'MANUAL_RECORD',
      }).lean(),
    ]);

    const maps = await resolveMetadataMaps({
      projectIds: [project._id.toString()],
      milestoneIds: [...txs.map((t) => t.milestoneId.toString()), ...ledgers.map((l) => l.milestoneId.toString())],
      userIds: [
        ...txs.flatMap((t) => [t.payerId.toString(), t.payeeId.toString()]),
        ...ledgers.flatMap((l) => [l.payerId.toString(), l.payeeId.toString()]),
      ],
    });

    let verifiedGrossPaise = 0;
    let totalCommissionPaise = 0;
    let totalNetOwnerPaise = 0;
    let totalRefundedPaise = 0;
    let reversedCommissionPaise = 0;

    for (const row of ledgers) {
      if (row.entryType === 'COMMISSION_CHARGE') {
        verifiedGrossPaise += row.grossEligibleAmountPaise;
        totalCommissionPaise += row.commissionAmountPaise;
        totalNetOwnerPaise += row.netOwnerAmountPaise;
      } else if (row.grossEligibleAmountPaise < 0) {
        totalRefundedPaise += Math.abs(row.grossEligibleAmountPaise);
        reversedCommissionPaise += Math.abs(row.commissionAmountPaise);
      }
    }

    const manualExternalRecordedPaise = manualMilestones.reduce(
      (sum, m) => sum + rupeesToPaise(m.amount || 0),
      0,
    );

    return {
      projectId: project._id.toString(),
      commissionDisclosure: disclosure,
      totals: {
        verifiedGrossPaise,
        totalCommissionPaise,
        totalNetOwnerPaise,
        totalRefundedPaise,
        reversedCommissionPaise,
        manualExternalRecordedPaise,
      },
      transactions: txs.map((t) => toTransactionDTO(t, maps)),
      ledgerEntries: ledgers.map((l) => toLedgerDTO(l, maps)),
      refunds: refunds.map((r) => toRefundDTO(r, maps)),
      agreements,
    };
  },

  async listAdminLedger(query: {
    page: number;
    limit: number;
    projectId?: string;
  }): Promise<PaginatedResponse<ProjectCommissionLedgerItem>> {
    const filter: Record<string, unknown> = {};
    if (query.projectId) filter.projectId = query.projectId;
    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectCommissionLedgerModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      ProjectCommissionLedgerModel.countDocuments(filter),
    ]);
    const maps = await resolveMetadataMaps({
      projectIds: docs.map((d) => d.projectId.toString()),
      milestoneIds: docs.map((d) => d.milestoneId.toString()),
      userIds: docs.flatMap((d) => [d.payerId.toString(), d.payeeId.toString()]),
    });
    return {
      items: docs.map((d) => toLedgerDTO(d, maps)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async listAdminPayments(query: {
    page: number;
    limit: number;
    projectId?: string;
    status?: ProjectPaymentStatus;
  }): Promise<PaginatedResponse<ProjectPaymentTransactionItem>> {
    const filter: Record<string, unknown> = {};
    if (query.projectId) filter.projectId = query.projectId;
    if (query.status) filter.status = query.status;
    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectPaymentTransactionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      ProjectPaymentTransactionModel.countDocuments(filter),
    ]);
    const maps = await resolveMetadataMaps({
      projectIds: docs.map((d) => d.projectId.toString()),
      milestoneIds: docs.map((d) => d.milestoneId.toString()),
      userIds: docs.flatMap((d) => [d.payerId.toString(), d.payeeId.toString()]),
    });
    return {
      items: docs.map((d) => toTransactionDTO(d, maps)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async listAdminRefunds(query: {
    page: number;
    limit: number;
    status?: ProjectRefundStatus;
  }): Promise<PaginatedResponse<ProjectPaymentRefundItem>> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectPaymentRefundModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      ProjectPaymentRefundModel.countDocuments(filter),
    ]);
    const maps = await resolveMetadataMaps({
      projectIds: docs.map((d) => d.projectId.toString()),
      milestoneIds: docs.map((d) => d.milestoneId.toString()),
      userIds: [],
    });
    return {
      items: docs.map((d) => toRefundDTO(d, maps)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },
};
