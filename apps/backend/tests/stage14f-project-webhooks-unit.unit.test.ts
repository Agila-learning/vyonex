import { describe, expect, it } from 'vitest';
import { verifyProjectPaymentWebhookPayload } from '../src/modules/projects/services/projectPayment.service';

describe('Stage 14F: Project Milestone Webhook Validation Unit Tests', () => {
  const baseTx = {
    paymentProvider: 'RAZORPAY',
    providerOrderId: 'order_proj_123',
    grossAmountPaise: 100_000,
    currency: 'INR',
    status: 'PROCESSING',
    projectId: { toString: () => 'proj_001' },
    milestoneId: { toString: () => 'ms_001' },
  };

  it('accepts valid payment.captured and order.paid payloads with matching order, amount, currency, and ownership notes', () => {
    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: baseTx,
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_proj_123',
          amount: 100_000,
          currency: 'INR',
          status: 'captured',
          notes: { projectId: 'proj_001', milestoneId: 'ms_001' },
        },
      }),
    ).toEqual({ valid: true, resolvedPaymentId: 'pay_001' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'order.paid',
        tx: { ...baseTx, providerPaymentId: 'pay_001' },
        orderEntity: {
          id: 'order_proj_123',
          amount: 100_000,
          amount_paid: 100_000,
          currency: 'INR',
          status: 'paid',
        },
      }),
    ).toEqual({ valid: true, resolvedPaymentId: 'pay_001' });
  });

  it('rejects order ID mismatches across transaction, order entity, and payment entity', () => {
    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: baseTx,
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_other_999',
          amount: 100_000,
          currency: 'INR',
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'ORDER_MISMATCH' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'order.paid',
        tx: baseTx,
        orderEntity: { id: 'order_proj_123', amount: 100_000, status: 'paid' },
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_mismatch',
          amount: 100_000,
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'ORDER_MISMATCH' });
  });

  it('rejects project/milestone ownership note mismatches, wrong amounts, currencies, statuses, and manual records', () => {
    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'order.paid',
        tx: baseTx,
        orderEntity: {
          id: 'order_proj_123',
          amount_paid: 100_000,
          status: 'paid',
          notes: { projectId: 'proj_attacker' },
        },
      }),
    ).toEqual({ valid: false, reason: 'PROJECT_OWNERSHIP_MISMATCH' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: baseTx,
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_proj_123',
          amount: 50_000,
          currency: 'INR',
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'AMOUNT_MISMATCH' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: baseTx,
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_proj_123',
          amount: 100_000,
          currency: 'USD',
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'CURRENCY_MISMATCH' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: baseTx,
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_proj_123',
          amount: 100_000,
          currency: 'INR',
          status: 'authorized',
        },
      }),
    ).toEqual({ valid: false, reason: 'PAYMENT_NOT_CAPTURED' });

    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: { ...baseTx, paymentProvider: 'MANUAL_RECORD' },
        paymentEntity: {
          id: 'pay_001',
          order_id: 'order_proj_123',
          amount: 100_000,
          currency: 'INR',
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'MANUAL_PAYMENT_NOT_GATEWAY_VERIFIABLE' });
  });

  it('blocks conflicting second provider payment IDs on already-settled or refunded transactions', () => {
    expect(
      verifyProjectPaymentWebhookPayload({
        eventName: 'payment.captured',
        tx: { ...baseTx, status: 'REFUNDED', providerPaymentId: 'pay_original' },
        paymentEntity: {
          id: 'pay_second_attempt',
          order_id: 'order_proj_123',
          amount: 100_000,
          currency: 'INR',
          status: 'captured',
        },
      }),
    ).toEqual({ valid: false, reason: 'PAYMENT_ALREADY_SETTLED_CONFLICT' });
  });
});
