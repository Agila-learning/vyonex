import crypto from 'crypto';
import Razorpay from 'razorpay';
import { AppError, BadRequestError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';

export interface RazorpayGatewayCustomerResponse {
  id: string;
  entity?: string;
  name?: string;
  email?: string;
  contact?: string;
  notes?: Record<string, string | number>;
  created_at?: number;
}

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
  created_at?: number;
  updated_at?: number;
  notes?: Record<string, string | number>;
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
  customer_id?: string;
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
  createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse>;
  fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse>;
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
    customerId: string;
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

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    const client = this.getClient();
    const cleanName = params.name
      .replace(/[^a-zA-Z0-9 .'()-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const safeName = cleanName.length >= 3 ? cleanName.slice(0, 50) : 'FIC VYONEX Member';
    const cleanEmail = params.email.trim().toLowerCase().slice(0, 64);
    const cleanContact = params.contact?.trim();

    const res = await client.customers.create({
      name: safeName,
      email: cleanEmail,
      ...(cleanContact ? { contact: cleanContact.slice(0, 15) } : {}),
      fail_existing: params.failExisting === false ? 0 : 1,
      notes: params.notes,
    });
    return res as unknown as RazorpayGatewayCustomerResponse;
  }

  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    const client = this.getClient();
    const res = await client.customers.fetch(customerId);
    return res as unknown as RazorpayGatewayCustomerResponse;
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
    customerId: string;
    startAtUnix?: number;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse> {
    const client = this.getClient();
    const payload = {
      plan_id: params.planId,
      total_count: params.totalCount,
      customer_id: params.customerId,
      customer_notify: 1,
      ...(params.startAtUnix ? { start_at: params.startAtUnix } : {}),
      notes: params.notes,
    };
    const res = await client.subscriptions.create(
      payload as Parameters<typeof client.subscriptions.create>[0] & { customer_id: string },
    );
    return res as unknown as RazorpayGatewaySubscriptionResponse;
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    const cleanId = subscriptionId?.trim();
    if (!cleanId) {
      throw new BadRequestError(
        'Razorpay subscription ID is required for gateway fetch',
        'INVALID_PROVIDER_SUBSCRIPTION_ID',
      );
    }

    const client = this.getClient();
    const timeoutMs = 10_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const res = await Promise.race([
        client.subscriptions.fetch(cleanId),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(
              new AppError({
                message: 'Razorpay subscription fetch timed out',
                statusCode: 504,
                code: 'RAZORPAY_GATEWAY_TIMEOUT',
              }),
            );
          }, timeoutMs);
        }),
      ]);
      return res as unknown as RazorpayGatewaySubscriptionResponse;
    } finally {
      if (timer) clearTimeout(timer);
    }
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

export function hasConfiguredRazorpayCredentials(): boolean {
  if (activeGatewayOverride) return true;
  const env = getEnv();
  return Boolean(env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim());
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
