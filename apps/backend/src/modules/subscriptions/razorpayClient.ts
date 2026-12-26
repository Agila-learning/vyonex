import crypto from 'crypto';
import Razorpay from 'razorpay';
import { AppError, BadRequestError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';

export interface RazorpayGatewaySubscriptionResponse {
  id: string;
  plan_id: string;
  status: string;
  short_url?: string;
  start_at?: number;
  charge_at?: number;
  current_start?: number | null;
  current_end?: number | null;
  ended_at?: number | null;
  customer_id?: string;
}

export interface RazorpayGatewayPaymentResponse {
  id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  vpa?: string;
  token_id?: string;
  invoice_id?: string;
  order_id?: string;
  error_code?: string;
  error_description?: string;
}

export interface RazorpayGatewayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status: string;
}

export interface RazorpayGatewayRefundResponse {
  id: string;
  payment_id: string;
  amount: number;
  status: string;
}

export interface IRazorpayGateway {
  createOrder(params: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayOrderResponse>;
  fetchOrder(orderId: string): Promise<RazorpayGatewayOrderResponse>;
  createSubscription(params: {
    planId: string;
    totalCount: number;
    startAtUnix?: number;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse>;
  fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse>;
  fetchPayment(paymentId: string): Promise<RazorpayGatewayPaymentResponse>;
  cancelSubscription(
    subscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<RazorpayGatewaySubscriptionResponse>;
  createRefund(params: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }): Promise<RazorpayGatewayRefundResponse>;
}

class LiveRazorpayGateway implements IRazorpayGateway {
  private getClient(): Razorpay {
    const env = getEnv();
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new AppError({
        message: 'Razorpay API credentials are not configured on the server',
        statusCode: 503,
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
    }
    return new Razorpay({
      key_id: env.RAZORPAY_KEY_ID,
      key_secret: env.RAZORPAY_KEY_SECRET,
    });
  }

  async createOrder(params: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayOrderResponse> {
    const client = this.getClient();
    const res = await client.orders.create({
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      notes: params.notes,
    });
    return res as unknown as RazorpayGatewayOrderResponse;
  }

  async fetchOrder(orderId: string): Promise<RazorpayGatewayOrderResponse> {
    const client = this.getClient();
    const res = await client.orders.fetch(orderId);
    return res as unknown as RazorpayGatewayOrderResponse;
  }

  async createSubscription(params: {
    planId: string;
    totalCount: number;
    startAtUnix?: number;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse> {
    const client = this.getClient();
    const res = await client.subscriptions.create({
      plan_id: params.planId,
      total_count: params.totalCount,
      customer_notify: 1,
      ...(params.startAtUnix ? { start_at: params.startAtUnix } : {}),
      notes: params.notes,
    });
    return res as unknown as RazorpayGatewaySubscriptionResponse;
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    const client = this.getClient();
    const res = await client.subscriptions.fetch(subscriptionId);
    return res as unknown as RazorpayGatewaySubscriptionResponse;
  }

  async fetchPayment(paymentId: string): Promise<RazorpayGatewayPaymentResponse> {
    const client = this.getClient();
    const res = await client.payments.fetch(paymentId);
    return res as unknown as RazorpayGatewayPaymentResponse;
  }

  async cancelSubscription(
    subscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<RazorpayGatewaySubscriptionResponse> {
    const client = this.getClient();
    const res = await client.subscriptions.cancel(subscriptionId, cancelAtCycleEnd);
    return res as unknown as RazorpayGatewaySubscriptionResponse;
  }

  async createRefund(params: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }): Promise<RazorpayGatewayRefundResponse> {
    const client = this.getClient();
    const res = await client.payments.refund(params.paymentId, {
      amount: params.amountPaise,
      notes: params.notes,
    });
    return res as unknown as RazorpayGatewayRefundResponse;
  }
}

const defaultGateway = new LiveRazorpayGateway();
let activeGatewayOverride: IRazorpayGateway | null = null;

export function setRazorpayGatewayAdapter(adapter: IRazorpayGateway | null): void {
  activeGatewayOverride = adapter;
}

export function getRazorpayGateway(): IRazorpayGateway {
  return activeGatewayOverride ?? defaultGateway;
}

// Razorpay Subscriptions signature: HMAC_SHA256(razorpay_payment_id + "|" + stored_subscription_id, key_secret)
export function verifySubscriptionCheckoutSignature(params: {
  razorpayPaymentId: string;
  storedSubscriptionId: string;
  razorpaySignature: string;
  secretOverride?: string;
}): boolean {
  const secret = params.secretOverride ?? getEnv().RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw new AppError({
      message: 'Razorpay key secret is not configured',
      statusCode: 503,
      code: 'RAZORPAY_NOT_CONFIGURED',
    });
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.razorpayPaymentId}|${params.storedSubscriptionId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.razorpaySignature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// Razorpay Order checkout signature: HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret)
export function verifyOrderCheckoutSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  secretOverride?: string;
}): boolean {
  const secret = params.secretOverride ?? getEnv().RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw new AppError({
      message: 'Razorpay key secret is not configured',
      statusCode: 503,
      code: 'RAZORPAY_NOT_CONFIGURED',
    });
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.razorpaySignature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// Razorpay Webhook signature: HMAC_SHA256(rawRequestBodyBytes, webhook_secret)
export function verifyRazorpayWebhookSignature(params: {
  rawBody: Buffer | string;
  signatureHeader?: string;
  secretOverride?: string;
}): boolean {
  const secret = params.secretOverride ?? getEnv().RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    throw new AppError({
      message: 'Razorpay webhook secret is not configured',
      statusCode: 503,
      code: 'RAZORPAY_WEBHOOK_SECRET_MISSING',
    });
  }
  if (!params.signatureHeader) {
    throw new BadRequestError('Missing X-Razorpay-Signature header', 'MISSING_WEBHOOK_SIGNATURE');
  }

  const expected = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
