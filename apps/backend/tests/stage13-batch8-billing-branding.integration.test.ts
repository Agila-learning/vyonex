import crypto from 'crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import {
  SubscriptionInvoiceModel,
  SubscriptionPaymentModel,
} from '../src/modules/subscriptions/models/billingAndEvents.model';
import {
  SubscriptionPlanModel,
  SubscriptionPlatformConfigModel,
} from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import {
  createInvoiceForCapturedPayment,
  getOrCreateSubscriptionConfig,
  subscriptionService,
} from '../src/modules/subscriptions/subscription.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

describe('Stage 13 Batch 8: Billing Branding Fallbacks & Merchant Identity Preservation (Isolated vyonex_test)', () => {
  const createdPaymentIds: mongoose.Types.ObjectId[] = [];
  const createdInvoiceIds: mongoose.Types.ObjectId[] = [];

  let preConfigDoc: Record<string, unknown> | null = null;
  let prePlanDocs: Array<Record<string, unknown>> = [];

  function assertSafeDb(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`Safety abort: connected DB is "${mongoose.connection.name}", expected "vyonex_test"`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(`Safety abort: email provider is "${getActiveEmailProvider().providerName}", expected "noop"`);
    }
  }

  async function restoreSharedPlansAndConfig(): Promise<void> {
    if (preConfigDoc) {
      await SubscriptionPlatformConfigModel.deleteOne({
        singletonKey: 'GLOBAL',
        _id: { $ne: preConfigDoc._id },
      });
      await SubscriptionPlatformConfigModel.replaceOne(
        { _id: preConfigDoc._id },
        preConfigDoc,
        { upsert: true },
      );
    } else {
      await SubscriptionPlatformConfigModel.deleteOne({ singletonKey: 'GLOBAL' });
    }

    const prePlanIds = prePlanDocs.map((d) => d._id);
    if (prePlanIds.length > 0) {
      await SubscriptionPlanModel.deleteMany({ _id: { $nin: prePlanIds } });
      for (const p of prePlanDocs) {
        await SubscriptionPlanModel.replaceOne({ _id: p._id }, p, { upsert: true });
      }
    } else {
      await SubscriptionPlanModel.deleteMany({
        code: {
          $in: [
            'PREMIUM_MONTHLY',
            'FREE_BASIC',
            'PREMIUM_YEARLY',
            'BUSINESS_MONTHLY',
            'ENTERPRISE_MONTHLY',
          ],
        },
      });
    }
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertSafeDb();
    preConfigDoc = (await SubscriptionPlatformConfigModel.findOne({
      singletonKey: 'GLOBAL',
    }).lean()) as Record<string, unknown> | null;
    prePlanDocs = (await SubscriptionPlanModel.find().lean()) as Array<Record<string, unknown>>;
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeDb();
        if (createdInvoiceIds.length > 0) {
          await SubscriptionInvoiceModel.deleteMany({ _id: { $in: createdInvoiceIds } });
        }
        if (createdPaymentIds.length > 0) {
          await SubscriptionPaymentModel.deleteMany({ _id: { $in: createdPaymentIds } });
        }
        await restoreSharedPlansAndConfig();

        expect(await SubscriptionInvoiceModel.countDocuments({ _id: { $in: createdInvoiceIds } })).toBe(0);
        expect(await SubscriptionPaymentModel.countDocuments({ _id: { $in: createdPaymentIds } })).toBe(0);
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('seeds FIC VYONEX marketing plan/benefit defaults cleanly while preserving legal merchant identity and existing DB plans', async () => {
    assertSafeDb();

    // Test fresh defaults cleanly by clearing GLOBAL & plans temporarily (restored in afterAll)
    await SubscriptionPlatformConfigModel.deleteOne({ singletonKey: 'GLOBAL' });
    await SubscriptionPlanModel.deleteMany({
      code: {
        $in: [
          'PREMIUM_MONTHLY',
          'FREE_BASIC',
          'PREMIUM_YEARLY',
          'BUSINESS_MONTHLY',
          'ENTERPRISE_MONTHLY',
        ],
      },
    });

    const cfg = await getOrCreateSubscriptionConfig();
    expect(cfg.merchantLegalName).toBe('VYONEX Technologies');
    expect(cfg.monthlyPricePaise).toBe(14900);
    expect(cfg.defaultTrialDays).toBe(7);
    expect(cfg.benefitsList[0]).toBe(
      'Full access to FIC VYONEX Pro Creator & Brand Analytics dashboards',
    );

    await subscriptionService.ensureDefaultPlansAndConfig();
    const monthly = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
    expect(monthly?.name).toBe('FIC VYONEX Premium');
    expect(monthly?.amountPaise).toBe(14900);
    expect(monthly?.trialDays).toBe(7);

    // Existing DB plan records are NOT mutated on subsequent calls ($setOnInsert preservation)
    await SubscriptionPlanModel.updateOne(
      { code: 'PREMIUM_MONTHLY' },
      { $set: { name: 'Custom Legacy Plan Label' } },
    );
    await subscriptionService.ensureDefaultPlansAndConfig();
    const preserved = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
    expect(preserved?.name).toBe('Custom Legacy Plan Label');
  });

  it('uses FIC VYONEX Member and FIC VYONEX Premium invoice fallbacks when user/sub records are absent without changing merchantLegalName or tax math', async () => {
    assertSafeDb();

    const orphanUserId = new mongoose.Types.ObjectId();
    const orphanSubId = new mongoose.Types.ObjectId();
    expect(await SubscriptionModel.exists({ _id: orphanSubId })).toBeNull();

    const payment = await SubscriptionPaymentModel.create({
      internalPaymentRef: `VX-PAY-B8-${RUN_TAG}-${crypto.randomBytes(2).toString('hex')}`,
      userId: orphanUserId,
      subscriptionId: orphanSubId,
      providerPaymentId: `pay_b8_${RUN_TAG}`,
      amountPaise: 14900,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'CAPTURED',
      paymentMethodCategory: 'UPI_AUTOPAY',
      isAuthorizationCharge: false,
    });
    createdPaymentIds.push(payment._id);

    const invoice = await createInvoiceForCapturedPayment(payment);
    expect(invoice).toBeTruthy();
    createdInvoiceIds.push(invoice!._id);

    expect(invoice!.customerName).toBe('FIC VYONEX Member');
    expect(invoice!.planName).toBe('FIC VYONEX Premium');
    expect(invoice!.merchantLegalName).toBe('VYONEX Technologies');
    expect(invoice!.totalAmountPaise).toBe(14900);
    expect(invoice!.subtotalPaise + invoice!.taxAmountPaise).toBe(14900);
  });
});
