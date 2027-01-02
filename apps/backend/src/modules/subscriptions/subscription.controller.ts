import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { entitlementService } from './entitlement.service';
import { subscriptionService } from './subscription.service';
import { subscriptionWebhookService } from './subscriptionWebhook.service';

export const subscriptionController = {
  listPlans: asyncHandler(async (_req: Request, res: Response) => {
    const plans = await subscriptionService.listPlans(false);
    return sendSuccess(res, plans, 'Subscription plans retrieved');
  }),

  getPlanById: asyncHandler(async (req: Request, res: Response) => {
    const plan = await subscriptionService.getPlanById(String(req.params.planId));
    return sendSuccess(res, plan, 'Subscription plan retrieved');
  }),

  getMySubscription: asyncHandler(async (req: Request, res: Response) => {
    const summary = await subscriptionService.getMySubscriptionSummary(req.auth!.userId);
    return sendSuccess(res, summary, 'Subscription summary retrieved');
  }),

  getMyHistory: asyncHandler(async (req: Request, res: Response) => {
    const history = await subscriptionService.getHistory(req.auth!.userId);
    return sendSuccess(res, history, 'Subscription history retrieved');
  }),

  createSubscription: asyncHandler(async (req: Request, res: Response) => {
    const checkout = await subscriptionService.createSubscriptionCheckout(req.auth!.userId, req.body);
    return sendSuccess(res, checkout, 'Razorpay subscription checkout initialized', 201);
  }),

  refreshStatus: asyncHandler(async (req: Request, res: Response) => {
    const refreshed = await subscriptionService.refreshSubscriptionStatus(
      req.auth!.userId,
      String(req.params.subscriptionId),
    );
    return sendSuccess(res, refreshed, 'Subscription status synchronized from Razorpay');
  }),

  verifyCheckout: asyncHandler(async (req: Request, res: Response) => {
    const sub = await subscriptionService.verifySubscriptionCheckout(
      req.auth!.userId,
      String(req.params.subscriptionId),
      req.body,
    );
    return sendSuccess(res, sub, 'Subscription checkout verified');
  }),

  cancelSubscription: asyncHandler(async (req: Request, res: Response) => {
    const sub = await subscriptionService.cancelSubscription(
      req.auth!.userId,
      String(req.params.subscriptionId),
      req.body,
    );
    return sendSuccess(res, sub, 'Subscription cancellation updated');
  }),

  reactivateSubscription: asyncHandler(async (req: Request, res: Response) => {
    const sub = await subscriptionService.reactivateSubscription(
      req.auth!.userId,
      String(req.params.subscriptionId),
    );
    return sendSuccess(res, sub, 'Subscription reactivated');
  }),

  getMyEntitlements: asyncHandler(async (req: Request, res: Response) => {
    const snapshot = await entitlementService.getUserEntitlementSnapshot(req.auth!.userId);
    return sendSuccess(res, snapshot, 'User entitlements retrieved');
  }),

  listMyPayments: asyncHandler(async (req: Request, res: Response) => {
    const payments = await subscriptionService.listMyPayments(req.auth!.userId);
    return sendSuccess(res, payments, 'Subscription payments retrieved');
  }),

  getPaymentById: asyncHandler(async (req: Request, res: Response) => {
    const payment = await subscriptionService.getPaymentById(
      req.auth!.userId,
      String(req.params.paymentId),
    );
    return sendSuccess(res, payment, 'Payment retrieved');
  }),

  retryPayment: asyncHandler(async (req: Request, res: Response) => {
    const result = await subscriptionService.retryPayment(
      req.auth!.userId,
      String(req.params.paymentId),
    );
    return sendSuccess(res, result, 'Payment recovery info retrieved');
  }),

  requestRefund: asyncHandler(async (req: Request, res: Response) => {
    const refund = await subscriptionService.requestRefund(
      req.auth!.userId,
      String(req.params.paymentId),
      req.body.reason,
    );
    return sendSuccess(res, refund, 'Refund request submitted for admin review', 201);
  }),

  listMyInvoices: asyncHandler(async (req: Request, res: Response) => {
    const invoices = await subscriptionService.listMyInvoices(req.auth!.userId);
    return sendSuccess(res, invoices, 'Invoices retrieved');
  }),

  downloadInvoicePdf: asyncHandler(async (req: Request, res: Response) => {
    const { invoice, buffer } = await subscriptionService.generateInvoicePdfBuffer(
      req.auth!.userId,
      String(req.params.invoiceId),
      false,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${invoice.invoiceNumber}.pdf"`,
    );
    res.status(200).send(buffer);
  }),

  listMyMandates: asyncHandler(async (req: Request, res: Response) => {
    const summary = await subscriptionService.getMySubscriptionSummary(req.auth!.userId);
    return sendSuccess(res, summary.mandates, 'Mandates retrieved');
  }),

  handleRazorpayWebhook: asyncHandler(async (req: Request, res: Response) => {
    const rawReq = req as Request & { rawBody?: Buffer };
    const rawBody = rawReq.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const signatureHeader = req.header('x-razorpay-signature') ?? undefined;
    const eventIdHeader = req.header('x-razorpay-event-id') ?? undefined;

    const result = await subscriptionWebhookService.processRazorpayWebhook({
      rawBody,
      signatureHeader,
      eventIdHeader,
      parsedBody: req.body,
    });
    return sendSuccess(res, result, 'Webhook processed');
  }),
};
