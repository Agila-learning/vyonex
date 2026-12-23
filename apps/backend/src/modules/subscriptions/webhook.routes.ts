import { Router } from 'express';
import { subscriptionController } from './subscription.controller';

export const webhookRouter = Router();

// Verified via raw request body + X-Razorpay-Signature header (no JWT auth)
webhookRouter.post('/razorpay', subscriptionController.handleRazorpayWebhook);
