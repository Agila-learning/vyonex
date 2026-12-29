import { describe, expect, it } from 'vitest';
import {
  inspectCancellationMandateEvidence,
  resolveSubscriptionCancellationOutcome,
} from '../src/modules/subscriptions/subscriptionWebhook.service';

describe('Stage 14D: Cancellation & Mandate Evidence Unit Tests', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');
  const futurePeriodEnd = new Date('2026-07-15T12:00:00.000Z');
  const pastPeriodEnd = new Date('2026-06-01T12:00:00.000Z');

  describe('inspectCancellationMandateEvidence', () => {
    it('treats ordinary API and dashboard cancellations without revocation metadata as non-revoked', () => {
      expect(
        inspectCancellationMandateEvidence({ source: 'api' }, undefined),
      ).toEqual({ confirmedRevocation: false, tokenId: undefined });

      expect(
        inspectCancellationMandateEvidence(
          { source: 'dashboard', reason: 'user_cancelled', token: 'tok_active_ref' },
          undefined,
        ),
      ).toEqual({ confirmedRevocation: false, tokenId: 'tok_active_ref' });
    });

    it('detects confirmed revocation when token.entity status or recurring_details status is cancelled/revoked', () => {
      expect(
        inspectCancellationMandateEvidence(
          { source: 'api' },
          { id: 'tok_123', status: 'cancelled' },
        ),
      ).toEqual({
        confirmedRevocation: true,
        tokenId: 'tok_123',
        indicator: 'token.status=cancelled',
      });

      expect(
        inspectCancellationMandateEvidence(undefined, {
          id: 'tok_456',
          status: 'confirmed',
          recurring_details: { status: 'revoked' },
        }),
      ).toEqual({
        confirmedRevocation: true,
        tokenId: 'tok_456',
        indicator: 'token.recurring_details.status=revoked',
      });
    });

    it('detects confirmed revocation when subscription metadata explicitly specifies mandate/token revocation', () => {
      expect(
        inspectCancellationMandateEvidence(
          { source: 'mandate_revoked', token: 'tok_789' },
          undefined,
        ),
      ).toEqual({
        confirmedRevocation: true,
        tokenId: 'tok_789',
        indicator: 'mandate_revoked',
      });

      expect(
        inspectCancellationMandateEvidence(
          { cancellation_reason: 'UPI AutoPay mandate revoked at bank' },
          undefined,
        ),
      ).toEqual({
        confirmedRevocation: true,
        tokenId: undefined,
        indicator: 'upi autopay mandate revoked at bank',
      });
    });
  });

  describe('resolveSubscriptionCancellationOutcome', () => {
    it('retains paid access until currentPeriodEnd (CANCEL_PENDING) for an active paid cycle', () => {
      const outcome = resolveSubscriptionCancellationOutcome(
        {
          status: 'ACTIVE',
          currentPeriodEnd: futurePeriodEnd,
          entitlementExpiresAt: futurePeriodEnd,
        },
        now,
      );

      expect(outcome.nextStatus).toBe('CANCEL_PENDING');
      expect(outcome.cancelAtCycleEnd).toBe(true);
      expect(outcome.hasPaidPeriodRemaining).toBe(true);
      expect(outcome.nextEntitlementExpiresAt?.getTime()).toBe(futurePeriodEnd.getTime());
      expect(outcome.clearScheduleFields).toBe(true);
    });

    it('clamps entitlementExpiresAt to existing earlier window and never extends it', () => {
      const earlierCap = new Date('2026-06-25T12:00:00.000Z');
      const outcome = resolveSubscriptionCancellationOutcome(
        {
          status: 'ACTIVE',
          currentPeriodEnd: futurePeriodEnd,
          entitlementExpiresAt: earlierCap,
        },
        now,
      );

      expect(outcome.nextStatus).toBe('CANCEL_PENDING');
      expect(outcome.nextEntitlementExpiresAt?.getTime()).toBe(earlierCap.getTime());
    });

    it('immediately transitions unpaid TRIALING, CREATED, and AUTHENTICATION_PENDING states to CANCELLED', () => {
      for (const unpaidStatus of ['TRIALING', 'CREATED', 'AUTHENTICATION_PENDING'] as const) {
        const outcome = resolveSubscriptionCancellationOutcome(
          {
            status: unpaidStatus,
            entitlementExpiresAt: futurePeriodEnd,
          },
          now,
        );
        expect(outcome.nextStatus).toBe('CANCELLED');
        expect(outcome.cancelAtCycleEnd).toBe(false);
        expect(outcome.hasPaidPeriodRemaining).toBe(false);
        expect(outcome.nextEntitlementExpiresAt?.getTime()).toBe(now.getTime());
      }
    });

    it('immediately transitions expired cycles (currentPeriodEnd <= now) to CANCELLED', () => {
      const outcome = resolveSubscriptionCancellationOutcome(
        {
          status: 'PAST_DUE',
          currentPeriodEnd: pastPeriodEnd,
          entitlementExpiresAt: futurePeriodEnd, // e.g., grace window
        },
        now,
      );

      expect(outcome.nextStatus).toBe('CANCELLED');
      expect(outcome.cancelAtCycleEnd).toBe(false);
      expect(outcome.nextEntitlementExpiresAt?.getTime()).toBe(now.getTime());
    });

    it('preserves terminal EXPIRED, SUSPENDED, and already CANCELLED states without reopening', () => {
      for (const terminalStatus of ['EXPIRED', 'SUSPENDED'] as const) {
        const outcome = resolveSubscriptionCancellationOutcome(
          {
            status: terminalStatus,
            currentPeriodEnd: futurePeriodEnd,
            entitlementExpiresAt: pastPeriodEnd,
          },
          now,
        );
        expect(outcome.nextStatus).toBe(terminalStatus);
        expect(outcome.preserveTerminal).toBe(true);
        expect(outcome.cancelAtCycleEnd).toBe(false);
        expect(outcome.nextEntitlementExpiresAt?.getTime()).toBe(pastPeriodEnd.getTime());
      }

      const alreadyCancelled = resolveSubscriptionCancellationOutcome(
        {
          status: 'CANCELLED',
          currentPeriodEnd: futurePeriodEnd,
          entitlementExpiresAt: pastPeriodEnd,
        },
        now,
      );
      expect(alreadyCancelled.nextStatus).toBe('CANCELLED');
      expect(alreadyCancelled.cancelAtCycleEnd).toBe(false);
      expect(alreadyCancelled.nextEntitlementExpiresAt?.getTime()).toBe(pastPeriodEnd.getTime());
    });
  });
});
