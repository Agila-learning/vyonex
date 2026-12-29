import { describe, expect, it } from 'vitest';
import { getRazorpayGateway, setRazorpayGatewayAdapter } from '../src/modules/subscriptions/razorpayClient';
import {
  evaluateResumeWebhookTransition,
  extractValidatedBillingDates,
  parseValidRazorpayTimestamp,
  resolveGatewayStatusTransition,
} from '../src/modules/subscriptions/subscriptionWebhook.service';

describe('Stage 14E: Resume, Billing Dates & Gateway Reconciliation Unit Tests', () => {
  const now = new Date('2026-07-01T12:00:00.000Z');
  const nowSec = Math.floor(now.getTime() / 1000);
  const existingStart = new Date('2026-06-10T12:00:00.000Z');
  const existingEnd = new Date('2026-07-10T12:00:00.000Z');
  const existingNextBilling = new Date('2026-07-10T12:00:00.000Z');

  describe('parseValidRazorpayTimestamp & extractValidatedBillingDates', () => {
    it('rejects zero, negative, NaN, non-numeric, and pre-2000 timestamps', () => {
      expect(parseValidRazorpayTimestamp(0)).toBeUndefined();
      expect(parseValidRazorpayTimestamp(-100)).toBeUndefined();
      expect(parseValidRazorpayTimestamp(Number.NaN)).toBeUndefined();
      expect(parseValidRazorpayTimestamp('1780000000')).toBeUndefined();
      expect(parseValidRazorpayTimestamp(null)).toBeUndefined();
      expect(parseValidRazorpayTimestamp(undefined)).toBeUndefined();
      expect(parseValidRazorpayTimestamp(1000)).toBeUndefined();

      const valid = parseValidRazorpayTimestamp(nowSec);
      expect(valid?.getTime()).toBe(now.getTime());
    });

    it('rejects inverted period ranges where current_end <= current_start', () => {
      const parsed = extractValidatedBillingDates({
        current_start: nowSec + 86400,
        current_end: nowSec,
        charge_at: nowSec + 2 * 86400,
      });
      expect(parsed.invalidPeriodRange).toBe(true);
      expect(parsed.currentPeriodStart).toBeUndefined();
      expect(parsed.currentPeriodEnd).toBeUndefined();
      expect(parsed.nextBillingAt).toBeInstanceOf(Date);
    });
  });

  describe('evaluateResumeWebhookTransition', () => {
    it('refreshes billing dates when payload carries valid timestamps and status is active', () => {
      const newStartSec = nowSec;
      const newEndSec = nowSec + 30 * 86400;
      const newChargeSec = nowSec + 30 * 86400;

      const res = evaluateResumeWebhookTransition({
        sub: {
          status: 'PAUSED',
          providerSubscriptionId: 'sub_123',
          mandateStatus: 'ACTIVE',
          lastSuccessfulPaymentId: 'pay_doc_1',
          currentPeriodStart: existingStart,
          currentPeriodEnd: existingEnd,
          nextBillingAt: existingNextBilling,
          entitlementExpiresAt: existingEnd,
        },
        subEntity: {
          id: 'sub_123',
          status: 'active',
          current_start: newStartSec,
          current_end: newEndSec,
          charge_at: newChargeSec,
        },
        now,
      });

      expect(res.canResume).toBe(true);
      expect(res.currentPeriodStart?.getTime()).toBe(newStartSec * 1000);
      expect(res.currentPeriodEnd?.getTime()).toBe(newEndSec * 1000);
      expect(res.nextBillingAt?.getTime()).toBe(newChargeSec * 1000);
      expect(res.entitlementExpiresAt?.getTime()).toBe(newEndSec * 1000);
    });

    it('preserves existing valid billing dates when payload omits dates or provides invalid dates', () => {
      const res = evaluateResumeWebhookTransition({
        sub: {
          status: 'PAUSED',
          providerSubscriptionId: 'sub_123',
          mandateStatus: 'ACTIVE',
          lastSuccessfulPaymentId: 'pay_doc_1',
          currentPeriodStart: existingStart,
          currentPeriodEnd: existingEnd,
          nextBillingAt: existingNextBilling,
          entitlementExpiresAt: existingEnd,
        },
        subEntity: {
          id: 'sub_123',
          status: 'active',
          current_start: -1,
          current_end: 0,
          charge_at: null,
        },
        now,
      });

      expect(res.canResume).toBe(true);
      expect(res.currentPeriodStart?.getTime()).toBe(existingStart.getTime());
      expect(res.currentPeriodEnd?.getTime()).toBe(existingEnd.getTime());
      expect(res.nextBillingAt?.getTime()).toBe(existingNextBilling.getTime());
      expect(res.entitlementExpiresAt?.getTime()).toBe(existingEnd.getTime());
    });

    it('rejects resume for revoked mandates, unpaid CREATED subscriptions, cancelled states, and non-active payloads', () => {
      expect(
        evaluateResumeWebhookTransition({
          sub: {
            status: 'PAUSED',
            providerSubscriptionId: 'sub_123',
            mandateStatus: 'REVOKED',
            lastSuccessfulPaymentId: 'pay_doc_1',
          },
          subEntity: { id: 'sub_123', status: 'active' },
          now,
        }),
      ).toEqual({ canResume: false, reason: 'MANDATE_REVOKED' });

      expect(
        evaluateResumeWebhookTransition({
          sub: {
            status: 'CREATED',
            providerSubscriptionId: 'sub_123',
            mandateStatus: 'PENDING_AUTHORIZATION',
          },
          subEntity: { id: 'sub_123', status: 'active' },
          now,
        }),
      ).toEqual({ canResume: false, reason: 'UNVERIFIED_PAYMENT_OR_CYCLE' });

      expect(
        evaluateResumeWebhookTransition({
          sub: {
            status: 'PAUSED',
            providerSubscriptionId: 'sub_123',
            mandateStatus: 'ACTIVE',
            lastSuccessfulPaymentId: 'pay_doc_1',
          },
          subEntity: { id: 'sub_123', status: 'paused' },
          now,
        }),
      ).toEqual({ canResume: false, reason: 'GATEWAY_STATUS_NOT_ACTIVE' });
    });
  });

  describe('resolveGatewayStatusTransition', () => {
    it('never overwrites a REVOKED mandate or CANCEL_PENDING subscription back to ACTIVE', () => {
      const revoked = resolveGatewayStatusTransition({
        sub: {
          status: 'CANCEL_PENDING',
          mandateStatus: 'REVOKED',
          lastSuccessfulPaymentId: 'pay_1',
          currentPeriodEnd: existingEnd,
          entitlementExpiresAt: existingEnd,
        },
        gwSub: {
          id: 'sub_1',
          plan_id: 'plan_1',
          status: 'active',
          current_end: nowSec + 30 * 86400,
        },
        gracePeriodDays: 3,
        now,
      });

      expect(revoked.apply).toBe(false);
      expect(revoked.nextStatus).toBe('CANCEL_PENDING');
    });

    it('maps pending, halted, paused, cancelled, completed, and expired states cleanly', () => {
      const pending = resolveGatewayStatusTransition({
        sub: { status: 'ACTIVE', currentPeriodEnd: existingEnd },
        gwSub: { id: 'sub_1', plan_id: 'plan_1', status: 'pending' },
        gracePeriodDays: 3,
        now,
      });
      expect(pending.apply).toBe(true);
      expect(pending.nextStatus).toBe('PAST_DUE');
      expect(pending.gracePeriodEndsAt).toBeInstanceOf(Date);

      const halted = resolveGatewayStatusTransition({
        sub: { status: 'ACTIVE', currentPeriodEnd: existingEnd },
        gwSub: { id: 'sub_1', plan_id: 'plan_1', status: 'halted' },
        gracePeriodDays: 3,
        now,
      });
      expect(halted.apply).toBe(true);
      expect(halted.nextStatus).toBe('PAYMENT_FAILED');
      expect(halted.clearNextBillingAt).toBe(true);

      const paused = resolveGatewayStatusTransition({
        sub: { status: 'ACTIVE', currentPeriodEnd: existingEnd },
        gwSub: { id: 'sub_1', plan_id: 'plan_1', status: 'paused' },
        gracePeriodDays: 3,
        now,
      });
      expect(paused.apply).toBe(true);
      expect(paused.nextStatus).toBe('PAUSED');

      const cancelledPaid = resolveGatewayStatusTransition({
        sub: {
          status: 'ACTIVE',
          mandateStatus: 'ACTIVE',
          currentPeriodEnd: existingEnd,
          entitlementExpiresAt: existingEnd,
        },
        gwSub: { id: 'sub_1', plan_id: 'plan_1', status: 'cancelled' },
        gracePeriodDays: 3,
        now,
      });
      expect(cancelledPaid.apply).toBe(true);
      expect(cancelledPaid.nextStatus).toBe('CANCEL_PENDING');
      expect(cancelledPaid.nextMandateStatus).toBeUndefined();

      const completed = resolveGatewayStatusTransition({
        sub: {
          status: 'ACTIVE',
          currentPeriodEnd: existingEnd,
          entitlementExpiresAt: existingEnd,
        },
        gwSub: { id: 'sub_1', plan_id: 'plan_1', status: 'completed' },
        gracePeriodDays: 3,
        now,
      });
      expect(completed.apply).toBe(true);
      expect(completed.nextStatus).toBe('EXPIRED');
      expect(completed.entitlementExpiresAt?.getTime()).toBe(now.getTime());
    });

    it('rejects stale gateway payloads with updated_at older than lastWebhookEventAt', () => {
      const stale = resolveGatewayStatusTransition({
        sub: {
          status: 'PAUSED',
          lastWebhookEventAt: new Date(now.getTime()),
        },
        gwSub: {
          id: 'sub_1',
          plan_id: 'plan_1',
          status: 'active',
          updated_at: nowSec - 600,
        },
        gracePeriodDays: 3,
        now,
      });

      expect(stale.apply).toBe(false);
      expect(stale.ignoreReason).toBe('STALE_GATEWAY_TIMESTAMP');
    });
  });

  describe('LiveRazorpayGateway.fetchSubscription identifier guard', () => {
    it('rejects empty provider subscription IDs before touching Razorpay SDK', async () => {
      setRazorpayGatewayAdapter(null);
      await expect(getRazorpayGateway().fetchSubscription('   ')).rejects.toMatchObject({
        code: 'INVALID_PROVIDER_SUBSCRIPTION_ID',
        statusCode: 400,
      });
    });
  });
});
