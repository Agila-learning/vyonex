import { Router } from 'express';
import { z } from 'zod';
import {
  cancelSubscriptionSchema,
  createSubscriptionSchema,
  refundRequestSchema,
  verifySubscriptionCheckoutSchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { subscriptionController } from './subscription.controller';

const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const planIdParam = z.object({ planId: oid });
const subIdParam = z.object({ subscriptionId: oid });
const payIdParam = z.object({ paymentId: oid });
const invIdParam = z.object({ invoiceId: oid });

export const subscriptionRouter = Router();

// Plans
subscriptionRouter.get('/plans', subscriptionController.listPlans);
subscriptionRouter.get(
  '/plans/:planId',
  validateRequest({ params: planIdParam }),
  subscriptionController.getPlanById,
);

// Authenticated User Subscription Endpoints
subscriptionRouter.use(authenticate);

subscriptionRouter.get('/me', subscriptionController.getMySubscription);
subscriptionRouter.get('/me/history', subscriptionController.getMyHistory);
subscriptionRouter.get('/me/entitlements', subscriptionController.getMyEntitlements);
subscriptionRouter.get('/me/payments', subscriptionController.listMyPayments);
subscriptionRouter.get('/me/invoices', subscriptionController.listMyInvoices);
subscriptionRouter.get('/me/mandates', subscriptionController.listMyMandates);

subscriptionRouter.post(
  '/create',
  validateRequest({ body: createSubscriptionSchema }),
  subscriptionController.createSubscription,
);

subscriptionRouter.post(
  '/:subscriptionId/refresh',
  validateRequest({ params: subIdParam }),
  subscriptionController.refreshStatus,
);

subscriptionRouter.post(
  '/:subscriptionId/checkout/verify',
  validateRequest({ params: subIdParam, body: verifySubscriptionCheckoutSchema }),
  subscriptionController.verifyCheckout,
);

subscriptionRouter.post(
  '/:subscriptionId/cancel',
  validateRequest({ params: subIdParam, body: cancelSubscriptionSchema }),
  subscriptionController.cancelSubscription,
);

subscriptionRouter.post(
  '/:subscriptionId/reactivate',
  validateRequest({ params: subIdParam }),
  subscriptionController.reactivateSubscription,
);

subscriptionRouter.get(
  '/payments/:paymentId',
  validateRequest({ params: payIdParam }),
  subscriptionController.getPaymentById,
);

subscriptionRouter.post(
  '/payments/:paymentId/retry',
  validateRequest({ params: payIdParam }),
  subscriptionController.retryPayment,
);

subscriptionRouter.post(
  '/payments/:paymentId/refund-request',
  validateRequest({ params: payIdParam, body: refundRequestSchema }),
  subscriptionController.requestRefund,
);

subscriptionRouter.get(
  '/invoices/:invoiceId/pdf',
  validateRequest({ params: invIdParam }),
  subscriptionController.downloadInvoicePdf,
);
