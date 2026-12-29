import mongoose from 'mongoose';
import {
  AdminSubscriptionAnalyticsSummary,
  FeatureEntitlementRule,
  PaginatedResponse,
  SubscriptionMandateItem,
  SubscriptionPaymentItem,
  SubscriptionPlanItem,
  SubscriptionPlanTier,
  SubscriptionPlatformConfigItem,
  SubscriptionRefundItem,
  SubscriptionStatus,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { BadRequestError, ConflictError, NotFoundError } from '../../common/errors/AppError';
import { adminService, AuditActor } from '../admin/admin.service';
import { notificationService } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import { entitlementService } from './entitlement.service';
import {
  SubscriptionPaymentModel,
  SubscriptionRefundModel,
} from './models/billingAndEvents.model';
import {
  SubscriptionEntitlementModel,
  SubscriptionPlanModel,
  SubscriptionPlatformConfigModel,
} from './models/planAndConfig.model';
import {
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionTrialModel,
} from './models/subscriptionCore.model';
import { getRazorpayGateway } from './razorpayClient';
import {
  applyIdempotentPaymentRefund,
  getOrCreateSubscriptionConfig,
  recordSubscriptionHistory,
  revokeSubscriptionEntitlementOnFullRefund,
  subscriptionService,
  toMandateDTO,
  toPaymentDTO,
  toPlanDTO,
  toRefundDTO,
  toSubscriptionDTO,
} from './subscription.service';

export const subscriptionAdminService = {
  async getAnalytics(): Promise<AdminSubscriptionAnalyticsSummary> {
    await subscriptionService.ensureDefaultPlansAndConfig();

    const [
      totalRegisteredUsers,
      trialActiveUsers,
      trialExpiredUsers,
      trialConvertedUsers,
      activeSubscribers,
      trialingSubscribers,
      cancelPendingSubscribers,
      cancelledSubscribers,
      expiredSubscribers,
      pastDueSubscribers,
      capturedAgg,
      failedAgg,
      refundedAgg,
      totalPaymentsCount,
      capturedPaymentsCount,
      totalMandatesCount,
      activeUpiMandates,
      totalUpiMandates,
      mrrAgg,
    ] = await Promise.all([
      UserModel.countDocuments(),
      SubscriptionTrialModel.countDocuments({ status: 'ACTIVE' }),
      SubscriptionTrialModel.countDocuments({ status: 'EXPIRED' }),
      SubscriptionTrialModel.countDocuments({ status: 'CONVERTED' }),
      SubscriptionModel.countDocuments({ status: 'ACTIVE' }),
      SubscriptionModel.countDocuments({ status: 'TRIALING' }),
      SubscriptionModel.countDocuments({ status: 'CANCEL_PENDING' }),
      SubscriptionModel.countDocuments({ status: 'CANCELLED' }),
      SubscriptionModel.countDocuments({ status: 'EXPIRED' }),
      SubscriptionModel.countDocuments({ status: { $in: ['PAST_DUE', 'PAYMENT_FAILED'] } }),
      SubscriptionPaymentModel.aggregate([
        { $match: { status: { $in: ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'] }, isAuthorizationCharge: false } },
        { $group: { _id: null, total: { $sum: '$amountPaise' } } },
      ]),
      SubscriptionPaymentModel.aggregate([
        { $match: { status: 'FAILED' } },
        { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$amountPaise' } } },
      ]),
      SubscriptionPaymentModel.aggregate([
        { $group: { _id: null, total: { $sum: '$refundedAmountPaise' } } },
      ]),
      SubscriptionPaymentModel.countDocuments({ isAuthorizationCharge: false }),
      SubscriptionPaymentModel.countDocuments({ status: 'CAPTURED', isAuthorizationCharge: false }),
      SubscriptionMandateModel.countDocuments(),
      SubscriptionMandateModel.countDocuments({ methodCategory: 'UPI_AUTOPAY', status: 'ACTIVE' }),
      SubscriptionMandateModel.countDocuments({ methodCategory: 'UPI_AUTOPAY' }),
      SubscriptionModel.aggregate([
        { $match: { status: 'ACTIVE' } },
        { $group: { _id: null, mrr: { $sum: '$amountPaise' } } },
      ]),
    ]);

    const totalTrialsAll = trialActiveUsers + trialExpiredUsers + trialConvertedUsers;
    const totalSubsAll =
      activeSubscribers + trialingSubscribers + cancelPendingSubscribers + cancelledSubscribers + expiredSubscribers + pastDueSubscribers;
    const mrrPaise = mrrAgg[0]?.mrr ?? 0;

    return {
      totalRegisteredUsers,
      trialActiveUsers,
      trialExpiredUsers,
      activeSubscribers,
      trialingSubscribers,
      cancelPendingSubscribers,
      cancelledSubscribers,
      expiredSubscribers,
      pastDueSubscribers,
      failedPaymentsCount: failedAgg[0]?.count ?? 0,
      totalCollectedRevenuePaise: capturedAgg[0]?.total ?? 0,
      projectedMonthlyRecurringRevenuePaise: mrrPaise,
      projectedAnnualRecurringRevenuePaise: mrrPaise * 12,
      totalRefundedPaise: refundedAgg[0]?.total ?? 0,
      outstandingFailedPaise: failedAgg[0]?.total ?? 0,
      trialToPaidConversionPercent:
        totalTrialsAll > 0 ? Math.round((trialConvertedUsers / totalTrialsAll) * 100) : 0,
      cancellationRatePercent:
        totalSubsAll > 0
          ? Math.round(((cancelledSubscribers + cancelPendingSubscribers) / totalSubsAll) * 100)
          : 0,
      paymentSuccessRatePercent:
        totalPaymentsCount > 0 ? Math.round((capturedPaymentsCount / totalPaymentsCount) * 100) : 0,
      upiAutopayMandateSuccessRatePercent:
        totalUpiMandates > 0
          ? Math.round((activeUpiMandates / totalUpiMandates) * 100)
          : totalMandatesCount > 0
            ? 0
            : 0,
    };
  },

  async listSubscriptions(query: {
    page: number;
    limit: number;
    search?: string;
    status?: SubscriptionStatus;
  }): Promise<PaginatedResponse<UserSubscriptionItem & { userEmail?: string; userName?: string }>> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim(), 'i');
      const matchedUsers = await UserModel.find({ $or: [{ email: rx }, { fullName: rx }] })
        .select('_id')
        .lean();
      filter.$or = [
        { providerSubscriptionId: rx },
        { userId: { $in: matchedUsers.map((u) => u._id) } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      SubscriptionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      SubscriptionModel.countDocuments(filter),
    ]);

    const userIds = Array.from(new Set(docs.map((d) => d.userId)));
    const users = await UserModel.find({ _id: { $in: userIds } }).select('email fullName').lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return {
      items: docs.map((d) => {
        const u = userMap.get(d.userId.toString());
        return {
          ...toSubscriptionDTO(d),
          userEmail: u?.email,
          userName: u?.fullName,
        };
      }),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  },

  async getSubscriptionDetail(subscriptionId: string) {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');

    const [user, trial, mandates, payments, history] = await Promise.all([
      UserModel.findById(sub.userId).select('fullName email roles status').lean(),
      SubscriptionTrialModel.findOne({ userId: sub.userId }).lean(),
      SubscriptionMandateModel.find({ subscriptionId: sub._id }).sort({ createdAt: -1 }),
      SubscriptionPaymentModel.find({ subscriptionId: sub._id }).sort({ transactionDate: -1 }),
      subscriptionService.getHistory(sub.userId.toString()),
    ]);

    return {
      subscription: toSubscriptionDTO(sub),
      user,
      trial,
      mandates: mandates.map(toMandateDTO),
      payments: payments.map(toPaymentDTO),
      history,
    };
  },

  async updateSubscriptionStatus(
    actor: AuditActor,
    subscriptionId: string,
    status: SubscriptionStatus,
    reason: string,
  ): Promise<UserSubscriptionItem> {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');

    // Never allow admins to fabricate an ACTIVE subscription without a confirmed payment or valid prior payment
    if (status === 'ACTIVE' && !sub.lastSuccessfulPaymentId && !sub.firstPaymentAt) {
      throw new BadRequestError(
        'Cannot force ACTIVE status without a verified payment record',
        'VERIFIED_PAYMENT_REQUIRED',
      );
    }

    const prevStatus = sub.status;
    sub.status = status;
    await sub.save();

    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId: sub.userId,
      fromStatus: prevStatus,
      toStatus: status,
      reason,
      actorType: 'ADMIN',
      actorId: actor.userId,
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SUBSCRIPTION_STATUS_UPDATED',
      targetType: 'SUBSCRIPTION',
      targetId: sub._id.toString(),
      metadata: { fromStatus: prevStatus, toStatus: status, reason },
    });

    return toSubscriptionDTO(sub);
  },

  async listPayments(page = 1, limit = 25): Promise<PaginatedResponse<SubscriptionPaymentItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      SubscriptionPaymentModel.find().sort({ transactionDate: -1 }).skip(skip).limit(limit),
      SubscriptionPaymentModel.countDocuments(),
    ]);
    return {
      items: docs.map(toPaymentDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listMandates(page = 1, limit = 25): Promise<PaginatedResponse<SubscriptionMandateItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      SubscriptionMandateModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      SubscriptionMandateModel.countDocuments(),
    ]);
    return {
      items: docs.map(toMandateDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listRefunds(page = 1, limit = 25): Promise<PaginatedResponse<SubscriptionRefundItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      SubscriptionRefundModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      SubscriptionRefundModel.countDocuments(),
    ]);
    return {
      items: docs.map(toRefundDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async processRefund(
    actor: AuditActor,
    refundId: string,
    action: 'APPROVE' | 'REJECT',
    adminNotes: string,
  ): Promise<SubscriptionRefundItem> {
    const refund = await SubscriptionRefundModel.findById(refundId);
    if (!refund) throw new NotFoundError('Refund request not found', 'REFUND_NOT_FOUND');
    if (['PROCESSED', 'REJECTED'].includes(refund.status)) {
      throw new BadRequestError('Refund request is already finalized', 'REFUND_FINALIZED');
    }

    const payment = await SubscriptionPaymentModel.findById(refund.paymentId);
    if (!payment) throw new NotFoundError('Original payment not found', 'PAYMENT_NOT_FOUND');

    refund.reviewedByAdminId = new mongoose.Types.ObjectId(actor.userId);
    refund.adminNotes = adminNotes;

    let revocationResult:
      | { revoked: boolean; fromStatus?: SubscriptionStatus; toStatus?: SubscriptionStatus }
      | undefined;

    if (action === 'REJECT') {
      refund.status = 'REJECTED';
      await refund.save();
    } else {
      if (payment.isAuthorizationCharge) {
        throw new BadRequestError(
          'Nominal mandate authorization charges are not eligible for subscription refunds',
          'AUTH_CHARGE_NOT_REFUNDABLE',
        );
      }
      const remainingPaise = payment.amountPaise - payment.refundedAmountPaise;
      if (payment.status === 'REFUNDED' || remainingPaise <= 0) {
        throw new ConflictError('This payment has already been fully refunded', 'ALREADY_REFUNDED');
      }
      if (refund.amountPaise > remainingPaise) {
        throw new ConflictError(
          'Refund amount exceeds remaining refundable payment balance',
          'REFUND_OVER_LIMIT',
        );
      }
      if (!payment.providerPaymentId) {
        throw new BadRequestError('Provider payment ID missing for Razorpay refund', 'NO_PROVIDER_PAYMENT');
      }
      refund.status = 'PROCESSING';
      await refund.save();

      const gwRefund = await getRazorpayGateway().createRefund({
        paymentId: payment.providerPaymentId,
        amountPaise: refund.amountPaise,
        notes: { refundId: refund._id.toString(), adminUserId: actor.userId },
      });

      refund.providerRefundId = gwRefund.id;
      if (gwRefund.status === 'processed') {
        const { applied, reason, payment: updatedPayment } = await applyIdempotentPaymentRefund({
          paymentId: payment._id,
          providerRefundId: gwRefund.id,
          amountPaise: refund.amountPaise,
        });
        if (!applied && reason === 'OVER_LIMIT') {
          refund.status = 'FAILED';
          await refund.save();
          throw new ConflictError(
            'Refund amount exceeds remaining refundable payment balance',
            'REFUND_OVER_LIMIT',
          );
        }
        refund.status = 'PROCESSED';
        refund.processedAt = new Date();
        if (updatedPayment) {
          payment.refundedAmountPaise = updatedPayment.refundedAmountPaise;
          payment.status = updatedPayment.status;
          if (applied && updatedPayment.status === 'REFUNDED' && !updatedPayment.isAuthorizationCharge) {
            revocationResult = await revokeSubscriptionEntitlementOnFullRefund({
              payment: updatedPayment,
              providerRefundId: gwRefund.id,
              actorType: 'ADMIN',
              actorId: actor.userId,
              reason: adminNotes,
            });
          }
        }
      } else {
        refund.status = 'PROCESSING';
      }
      await refund.save();
    }

    await adminService.recordAuditLog({
      actor,
      action: `ADMIN_SUBSCRIPTION_REFUND_${action}`,
      targetType: 'SUBSCRIPTION_REFUND',
      targetId: refund._id.toString(),
      metadata: {
        paymentId: payment._id.toString(),
        amountPaise: refund.amountPaise,
        status: refund.status,
        adminNotes,
        ...(revocationResult
          ? {
              entitlementRevoked: revocationResult.revoked,
              subscriptionStatusFrom: revocationResult.fromStatus,
              subscriptionStatusTo: revocationResult.toStatus,
            }
          : {}),
      },
    });

    await notificationService.notify({
      recipientId: refund.userId.toString(),
      actorId: actor.userId,
      type: refund.status === 'PROCESSED' ? 'REFUND_COMPLETED' : 'REFUND_INITIATED',
      title: `Refund ${refund.status}`,
      message: adminNotes,
      entityType: 'SUBSCRIPTION_REFUND',
      entityId: refund._id.toString(),
      idempotencyKey: `refund_admin:${refund._id.toString()}:${refund.status}`,
    });

    return toRefundDTO(refund);
  },

  async getConfig(): Promise<SubscriptionPlatformConfigItem> {
    return getOrCreateSubscriptionConfig();
  },

  async updateConfig(
    actor: AuditActor,
    input: Partial<SubscriptionPlatformConfigItem>,
  ): Promise<SubscriptionPlatformConfigItem> {
    const doc = await SubscriptionPlatformConfigModel.findOneAndUpdate(
      { singletonKey: 'GLOBAL' },
      { $set: { ...input, updatedBy: new mongoose.Types.ObjectId(actor.userId) } },
      { upsert: true, new: true },
    );

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SUBSCRIPTION_CONFIG_UPDATED',
      targetType: 'SUBSCRIPTION_CONFIG',
      targetId: doc._id.toString(),
      metadata: input as Record<string, unknown>,
    });

    return getOrCreateSubscriptionConfig();
  },

  async updatePlan(
    actor: AuditActor,
    planId: string,
    input: Partial<{
      name: string;
      description: string;
      amountPaise: number;
      trialDays: number;
      razorpayPlanId: string;
      benefits: string[];
      isActive: boolean;
    }>,
  ): Promise<SubscriptionPlanItem> {
    const doc = await SubscriptionPlanModel.findByIdAndUpdate(
      planId,
      { $set: input },
      { new: true },
    );
    if (!doc) throw new NotFoundError('Plan not found', 'PLAN_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SUBSCRIPTION_PLAN_UPDATED',
      targetType: 'SUBSCRIPTION_PLAN',
      targetId: doc._id.toString(),
      metadata: input as Record<string, unknown>,
    });

    return toPlanDTO(doc);
  },

  async updateEntitlementRule(
    actor: AuditActor,
    featureKey: string,
    input: { requiredTier: SubscriptionPlanTier; isEnforced: boolean },
  ): Promise<FeatureEntitlementRule> {
    await entitlementService.ensureDefaultEntitlements();
    const doc = await SubscriptionEntitlementModel.findOneAndUpdate(
      { featureKey: featureKey.toUpperCase() },
      {
        $set: {
          requiredTier: input.requiredTier,
          isEnforced: input.isEnforced,
          updatedBy: new mongoose.Types.ObjectId(actor.userId),
        },
      },
      { new: true },
    );
    if (!doc) throw new NotFoundError('Entitlement rule not found', 'ENTITLEMENT_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_ENTITLEMENT_UPDATED',
      targetType: 'SUBSCRIPTION_ENTITLEMENT',
      targetId: doc._id.toString(),
      metadata: { featureKey: doc.featureKey, ...input },
    });

    return {
      id: doc._id.toString(),
      featureKey: doc.featureKey,
      name: doc.name,
      module: doc.module,
      description: doc.description,
      requiredTier: doc.requiredTier,
      isEnforced: doc.isEnforced,
      updatedAt: doc.updatedAt.toISOString(),
    };
  },

  async exportCsvReport(): Promise<string> {
    const payments = await SubscriptionPaymentModel.find().sort({ transactionDate: -1 }).limit(500).lean();
    const header = 'InternalRef,UserId,SubscriptionId,ProviderPaymentId,AmountPaise,RefundedPaise,Currency,Status,Method,TransactionDate';
    const rows = payments.map((p) =>
      [
        p.internalPaymentRef,
        p.userId.toString(),
        p.subscriptionId.toString(),
        p.providerPaymentId ?? '',
        p.amountPaise,
        p.refundedAmountPaise,
        p.currency,
        p.status,
        p.paymentMethodCategory,
        p.transactionDate.toISOString(),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  },
};
