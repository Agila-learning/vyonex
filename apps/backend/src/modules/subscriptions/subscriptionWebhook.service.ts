import crypto from 'crypto';
import { PaymentMethodCategory } from '@vyonex/shared-types';
import { BadRequestError } from '../../common/errors/AppError';
import { logger } from '../../config/logger';
import { notificationService } from '../notifications/notification.service';
import { projectPaymentService } from '../projects/services/projectPayment.service';
import {
  SubscriptionPaymentModel,
  SubscriptionRefundModel,
  SubscriptionWebhookEventModel,
} from './models/billingAndEvents.model';
import {
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionTrialModel,
} from './models/subscriptionCore.model';
import {
  getRazorpayGateway,
  verifyRazorpayWebhookSignature,
} from './razorpayClient';
import {
  createInvoiceForCapturedPayment,
  getOrCreateSubscriptionConfig,
  recordSubscriptionHistory,
} from './subscription.service';

function mapGatewayMethod(method?: string): PaymentMethodCategory {
  if (method === 'upi') return 'UPI_AUTOPAY';
  if (method === 'card') return 'CARD_RECURRING';
  if (method === 'emandate' || method === 'nach') return 'EMANDATE';
  return 'OTHER';
}

interface RazorpayWebhookPayload {
  event: string;
  created_at?: number;
  payload?: {
    subscription?: {
      entity?: {
        id: string;
        status?: string;
        current_start?: number | null;
        current_end?: number | null;
        charge_at?: number | null;
        start_at?: number | null;
        ended_at?: number | null;
        customer_id?: string;
      };
    };
    payment?: {
      entity?: {
        id: string;
        amount: number;
        currency?: string;
        status?: string;
        method?: string;
        vpa?: string;
        token_id?: string;
        invoice_id?: string;
        order_id?: string;
        error_code?: string;
        error_description?: string;
      };
    };
    refund?: {
      entity?: {
        id: string;
        payment_id: string;
        amount: number;
        status?: string;
      };
    };
    token?: {
      entity?: {
        id: string;
        status?: string;
      };
    };
    order?: {
      entity?: {
        id: string;
      };
    };
    dispute?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
        reason_description?: string;
      };
    };
  };
}

export const subscriptionWebhookService = {
  async processRazorpayWebhook(params: {
    rawBody: Buffer | string;
    signatureHeader?: string;
    eventIdHeader?: string;
    parsedBody: RazorpayWebhookPayload;
  }): Promise<{
    accepted: boolean;
    status: 'PROCESSED' | 'IGNORED_DUPLICATE' | 'IGNORED_STALE';
    eventId: string;
  }> {
    const valid = verifyRazorpayWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
    });
    if (!valid) {
      logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestError('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const eventName = params.parsedBody?.event || 'unknown';
    const subEntity = params.parsedBody?.payload?.subscription?.entity;
    const payEntity = params.parsedBody?.payload?.payment?.entity;
    const refundEntity = params.parsedBody?.payload?.refund?.entity;
    const tokenEntity = params.parsedBody?.payload?.token?.entity;
    const orderEntity = params.parsedBody?.payload?.order?.entity;
    const disputeEntity = params.parsedBody?.payload?.dispute?.entity;

    const eventId =
      params.eventIdHeader?.trim() ||
      `rzp_hash_${crypto.createHash('sha256').update(params.rawBody).digest('hex').slice(0, 32)}`;
    const eventCreatedAt = params.parsedBody?.created_at
      ? new Date(params.parsedBody.created_at * 1000)
      : new Date();

    // Check if this webhook belongs to a Phase 2 Project Milestone Payment before touching subscription webhook log
    const projResult = await projectPaymentService.processProjectWebhookEvent({
      eventId,
      eventName,
      eventCreatedAt,
      orderId: orderEntity?.id ?? payEntity?.order_id,
      paymentEntity: payEntity,
      refundEntity,
      disputeEntity,
    });
    if (projResult.handledAsProjectEvent) {
      return {
        accepted: true,
        status: projResult.status === 'IGNORED_DUPLICATE' ? 'IGNORED_DUPLICATE' : 'PROCESSED',
        eventId,
      };
    }

    // Idempotent duplicate check using unique eventId index
    let eventDoc;
    try {
      eventDoc = await SubscriptionWebhookEventModel.create({
        eventId,
        eventName,
        provider: 'RAZORPAY',
        providerSubscriptionId: subEntity?.id,
        providerPaymentId: payEntity?.id ?? refundEntity?.payment_id,
        eventCreatedAt,
        processingStatus: 'RECEIVED',
        payloadSummary: {
          subscriptionStatus: subEntity?.status,
          paymentStatus: payEntity?.status,
          refundStatus: refundEntity?.status,
        },
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return { accepted: true, status: 'IGNORED_DUPLICATE', eventId };
      }
      throw err;
    }

    try {
      const cfg = await getOrCreateSubscriptionConfig();
      let sub = subEntity?.id
        ? await SubscriptionModel.findOne({ providerSubscriptionId: subEntity.id })
        : null;

      if (!sub && tokenEntity?.id) {
        const mandate = await SubscriptionMandateModel.findOne({ providerTokenId: tokenEntity.id });
        if (mandate) {
          sub = await SubscriptionModel.findById(mandate.subscriptionId);
        }
      }

      if (!sub && payEntity?.id) {
        const payDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: payEntity.id });
        if (payDoc) {
          sub = await SubscriptionModel.findById(payDoc.subscriptionId);
        }
      }

      // Out-of-order check: ignore older downgrade events when a newer verified webhook already updated this subscription
      if (sub && sub.lastWebhookEventAt && eventCreatedAt < sub.lastWebhookEventAt) {
        if (eventName !== 'refund.processed' && eventName !== 'subscription.charged') {
          eventDoc.processingStatus = 'IGNORED_STALE';
          await eventDoc.save();
          return { accepted: true, status: 'IGNORED_STALE', eventId };
        }
      }

      const now = new Date();

      if (sub) {
        const userId = sub.userId.toString();
        const prevStatus = sub.status;

        if (eventName === 'subscription.authenticated') {
          if (payEntity?.token_id) {
            await SubscriptionMandateModel.updateOne(
              { subscriptionId: sub._id },
              {
                $set: {
                  providerTokenId: payEntity.token_id,
                  status: 'ACTIVE',
                  authorizedAt: now,
                  ...(payEntity.vpa ? { upiHandleMasked: payEntity.vpa } : {}),
                },
              },
            );
          }
          sub.mandateStatus = 'ACTIVE';
          sub.mandateAuthorizedAt = sub.mandateAuthorizedAt ?? now;
          // Out-of-order guard: don't downgrade an already ACTIVE paid subscription back to TRIALING
          if (sub.status === 'CREATED' || sub.status === 'AUTHENTICATION_PENDING') {
            if (sub.trialExpiresAt && sub.trialExpiresAt > now) {
              sub.status = 'TRIALING';
              sub.entitlementExpiresAt = sub.trialExpiresAt;
            }
          }
          await notificationService.notify({
            recipientId: userId,
            type: 'MANDATE_ACTIVATED',
            title: 'Mandate Authenticated',
            message: 'Your recurring payment mandate has been confirmed by Razorpay.',
            entityType: 'SUBSCRIPTION_MANDATE',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_mandate_auth:${eventId}`,
          });
        } else if (eventName === 'subscription.activated') {
          sub.status = 'ACTIVE';
          sub.mandateStatus = 'ACTIVE';
          sub.currentPeriodStart = subEntity?.current_start
            ? new Date(subEntity.current_start * 1000)
            : sub.currentPeriodStart ?? now;
          sub.currentPeriodEnd = subEntity?.current_end
            ? new Date(subEntity.current_end * 1000)
            : sub.currentPeriodEnd ?? new Date(now.getTime() + 30 * 86400_000);
          sub.entitlementExpiresAt = sub.currentPeriodEnd;
          sub.nextBillingAt = subEntity?.charge_at
            ? new Date(subEntity.charge_at * 1000)
            : sub.currentPeriodEnd;

          await SubscriptionTrialModel.updateOne(
            { userId, status: { $in: ['ACTIVE', 'EXPIRED'] } },
            { $set: { status: 'CONVERTED', convertedAt: now } },
          );
          await notificationService.notify({
            recipientId: userId,
            type: 'SUBSCRIPTION_ACTIVATED',
            title: 'VYONEX Premium Active',
            message: `Your VYONEX Premium membership is now active through ${sub.currentPeriodEnd.toUTCString()}.`,
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_sub_act:${eventId}`,
          });
        } else if (eventName === 'subscription.charged' && payEntity) {
          const isRenewal = Boolean(sub.firstPaymentAt);
          const methodCategory = mapGatewayMethod(payEntity.method);
          const pStart = subEntity?.current_start
            ? new Date(subEntity.current_start * 1000)
            : now;
          const pEnd = subEntity?.current_end
            ? new Date(subEntity.current_end * 1000)
            : new Date(now.getTime() + 30 * 86400_000);

          let payDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: payEntity.id });
          if (!payDoc) {
            payDoc = await SubscriptionPaymentModel.create({
              internalPaymentRef: `VX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
              userId,
              subscriptionId: sub._id,
              providerPaymentId: payEntity.id,
              providerOrderId: payEntity.order_id,
              providerInvoiceId: payEntity.invoice_id,
              providerSubscriptionId: sub.providerSubscriptionId,
              amountPaise: payEntity.amount,
              refundedAmountPaise: 0,
              currency: 'INR',
              status: 'CAPTURED',
              paymentMethodCategory: methodCategory,
              billingPeriodStart: pStart,
              billingPeriodEnd: pEnd,
              transactionDate: now,
              isAuthorizationCharge: false,
              disclosedPurpose: `${sub.planName} recurring cycle payment`,
            });
          } else if (payDoc.status !== 'CAPTURED') {
            payDoc.status = 'CAPTURED';
            await payDoc.save();
          }

          await createInvoiceForCapturedPayment(payDoc);

          sub.status = 'ACTIVE';
          sub.mandateStatus = 'ACTIVE';
          sub.firstPaymentAt = sub.firstPaymentAt ?? now;
          sub.lastSuccessfulPaymentId = payDoc._id;
          sub.lastSuccessfulPaymentAt = now;
          sub.currentPeriodStart = pStart;
          sub.currentPeriodEnd = pEnd;
          sub.entitlementExpiresAt = pEnd;
          sub.nextBillingAt = subEntity?.charge_at ? new Date(subEntity.charge_at * 1000) : pEnd;
          sub.gracePeriodEndsAt = undefined;
          sub.lastFailureReason = undefined;

          await SubscriptionTrialModel.updateOne(
            { userId, status: { $in: ['ACTIVE', 'EXPIRED'] } },
            { $set: { status: 'CONVERTED', convertedAt: now } },
          );

          await notificationService.notify({
            recipientId: userId,
            type: isRenewal ? 'RENEWAL_SUCCESS' : 'PAYMENT_SUCCESS',
            title: isRenewal ? 'Subscription Renewed' : 'Subscription Payment Confirmed',
            message: `Payment of INR ${(payEntity.amount / 100).toFixed(2)} succeeded (${payEntity.id}). Access valid until ${pEnd.toUTCString()}.`,
            entityType: 'SUBSCRIPTION_PAYMENT',
            entityId: payDoc._id.toString(),
            idempotencyKey: `wh_charged:${payEntity.id}`,
          });
        } else if (eventName === 'payment.failed' || eventName === 'subscription.pending' || eventName === 'subscription.halted') {
          const graceEnd = new Date(now.getTime() + cfg.gracePeriodDays * 86400_000);
          if (payEntity?.id) {
            await SubscriptionPaymentModel.updateOne(
              { providerPaymentId: payEntity.id },
              {
                $setOnInsert: {
                  internalPaymentRef: `VX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
                  userId,
                  subscriptionId: sub._id,
                  providerPaymentId: payEntity.id,
                  providerSubscriptionId: sub.providerSubscriptionId,
                  amountPaise: payEntity.amount ?? sub.amountPaise,
                  currency: 'INR',
                  status: 'FAILED',
                  paymentMethodCategory: mapGatewayMethod(payEntity.method),
                  transactionDate: now,
                  failureCode: payEntity.error_code,
                  failureReason: payEntity.error_description || 'Recurring debit failed',
                  isAuthorizationCharge: false,
                },
              },
              { upsert: true },
            );
          }

          sub.status = eventName === 'subscription.halted' ? 'PAYMENT_FAILED' : 'PAST_DUE';
          sub.lastFailedPaymentAt = now;
          sub.lastFailureReason =
            payEntity?.error_description || `Provider event ${eventName} reported payment failure`;
          if (!sub.gracePeriodEndsAt || sub.gracePeriodEndsAt < graceEnd) {
            sub.gracePeriodEndsAt = graceEnd;
          }

          await notificationService.notify({
            recipientId: userId,
            type: 'PAYMENT_FAILED',
            title: 'Subscription Payment Failed',
            message: `${sub.lastFailureReason}. Retry payment before ${sub.gracePeriodEndsAt.toUTCString()} to retain Premium access.`,
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_fail:${eventId}`,
          });
        } else if (eventName === 'subscription.cancelled') {
          sub.status = 'CANCELLED';
          sub.cancelledAt = sub.cancelledAt ?? now;
          if (!sub.currentPeriodEnd || sub.currentPeriodEnd <= now) {
            sub.entitlementExpiresAt = now;
          }
          await notificationService.notify({
            recipientId: userId,
            type: 'SUBSCRIPTION_CANCELLED',
            title: 'Subscription Cancelled',
            message: 'Your subscription and recurring billing mandate have been cancelled.',
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_cancel:${eventId}`,
          });
        } else if (eventName === 'subscription.paused') {
          sub.status = 'PAUSED';
        } else if (eventName === 'subscription.resumed') {
          sub.status = 'ACTIVE';
        } else if (eventName === 'subscription.completed') {
          sub.status = 'EXPIRED';
          await notificationService.notify({
            recipientId: userId,
            type: 'SUBSCRIPTION_EXPIRED',
            title: 'Subscription Term Completed',
            message: 'Your billing term completed. Renew anytime to keep VYONEX Premium benefits.',
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_completed:${eventId}`,
          });
        } else if (eventName === 'token.cancelled') {
          sub.mandateStatus = 'REVOKED';
          await SubscriptionMandateModel.updateMany(
            { subscriptionId: sub._id },
            { $set: { status: 'REVOKED', revokedAt: now } },
          );
          await notificationService.notify({
            recipientId: userId,
            type: 'MANDATE_REVOKED',
            title: 'Recurring Mandate Revoked',
            message: 'Your UPI AutoPay / card mandate was cancelled with your bank. Update your payment method to continue renewals.',
            entityType: 'SUBSCRIPTION_MANDATE',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_token_revoked:${eventId}`,
          });
        }

        if (!sub.lastWebhookEventAt || eventCreatedAt >= sub.lastWebhookEventAt) {
          sub.lastWebhookEventAt = eventCreatedAt;
        }
        await sub.save();

        if (prevStatus !== sub.status) {
          await recordSubscriptionHistory({
            subscriptionId: sub._id,
            userId,
            fromStatus: prevStatus,
            toStatus: sub.status,
            reason: `Webhook processed: ${eventName}`,
            actorType: 'WEBHOOK',
            metadata: { eventId },
          });
        }
      }

      if (eventName === 'refund.processed' && refundEntity) {
        const payDoc = await SubscriptionPaymentModel.findOne({
          providerPaymentId: refundEntity.payment_id,
        });
        if (payDoc) {
          const newRefunded = Math.min(
            payDoc.amountPaise,
            payDoc.refundedAmountPaise + (refundEntity.amount || 0),
          );
          payDoc.refundedAmountPaise = newRefunded;
          payDoc.status = newRefunded >= payDoc.amountPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
          await payDoc.save();

          await SubscriptionRefundModel.updateOne(
            { paymentId: payDoc._id, status: { $in: ['REQUESTED', 'APPROVED', 'PROCESSING'] } },
            {
              $set: {
                providerRefundId: refundEntity.id,
                status: 'PROCESSED',
                processedAt: now,
              },
            },
          );

          await notificationService.notify({
            recipientId: payDoc.userId.toString(),
            type: 'REFUND_COMPLETED',
            title: 'Refund Processed',
            message: `Refund of INR ${((refundEntity.amount || 0) / 100).toFixed(2)} processed (${refundEntity.id}).`,
            entityType: 'SUBSCRIPTION_REFUND',
            entityId: payDoc._id.toString(),
            idempotencyKey: `wh_refund:${refundEntity.id}`,
          });
        }
      }

      eventDoc.processingStatus = 'PROCESSED';
      await eventDoc.save();
      return { accepted: true, status: 'PROCESSED', eventId };
    } catch (err) {
      eventDoc.processingStatus = 'FAILED';
      eventDoc.errorMessage = err instanceof Error ? err.message : String(err);
      await eventDoc.save();
      throw err;
    }
  },

  // Manual reconciliation endpoint/helper to fetch live state from Razorpay
  async reconcileFromGateway(subscriptionId: string): Promise<void> {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub?.providerSubscriptionId) return;
    const gwSub = await getRazorpayGateway().fetchSubscription(sub.providerSubscriptionId);
    if (gwSub.status === 'active' && sub.status !== 'ACTIVE') {
      const prev = sub.status;
      sub.status = 'ACTIVE';
      if (gwSub.current_end) {
        sub.currentPeriodEnd = new Date(gwSub.current_end * 1000);
        sub.entitlementExpiresAt = sub.currentPeriodEnd;
      }
      await sub.save();
      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId: sub.userId,
        fromStatus: prev,
        toStatus: sub.status,
        reason: 'Reconciled subscription state from Razorpay API',
        actorType: 'SYSTEM',
      });
    }
  },
};
