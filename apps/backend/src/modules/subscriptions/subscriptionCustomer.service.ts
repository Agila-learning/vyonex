import mongoose from 'mongoose';
import { SubscriptionStatus } from '@vyonex/shared-types';
import { maskEmailForLogs } from '../../common/email/brevoEmailProvider';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { logger } from '../../config/logger';
import { AdminAuditLogModel } from '../admin/adminAuditLog.model';
import { UserModel } from '../users/user.model';
import {
  SubscriptionModel,
  SubscriptionStatusHistoryModel,
} from './models/subscriptionCore.model';
import { getRazorpayGateway } from './razorpayClient';

const inFlightCustomerResolutions = new Map<
  string,
  Promise<{
    customerId: string;
    customerPrefill: { name: string; email: string; contact?: string };
  }>
>();

export function maskRazorpayIdentifier(id?: string | null): string | undefined {
  if (!id) return undefined;
  const trimmed = id.trim();
  if (trimmed.length <= 8) return `***${trimmed.slice(-4)}`;
  return `${trimmed.slice(0, 9)}***${trimmed.slice(-4)}`;
}

function isDuplicateCustomerGatewayError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const record = err as {
    message?: unknown;
    description?: unknown;
    error?: { description?: unknown; code?: unknown; reason?: unknown };
  };
  const combined = [
    typeof record.message === 'string' ? record.message : '',
    typeof record.description === 'string' ? record.description : '',
    typeof record.error?.description === 'string' ? record.error.description : '',
    typeof record.error?.reason === 'string' ? record.error.reason : '',
  ]
    .join(' ')
    .toLowerCase();

  return (
    combined.includes('already exists') ||
    combined.includes('customer already') ||
    combined.includes('duplicate customer')
  );
}

export async function recordCustomerOwnershipMismatchAudit(params: {
  userId: string;
  actorEmail?: string;
  action:
    | 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH'
    | 'RAZORPAY_CHECKOUT_CUSTOMER_MISMATCH'
    | 'RAZORPAY_WEBHOOK_CUSTOMER_MISMATCH'
    | 'RAZORPAY_RECONCILIATION_CUSTOMER_MISMATCH';
  targetType: 'USER' | 'SUBSCRIPTION';
  targetId: string;
  expectedCustomerId?: string;
  actualCustomerId?: string;
  providerSubscriptionId?: string;
  source: 'CUSTOMER_RESOLUTION' | 'SUBSCRIPTION_CREATE' | 'CHECKOUT_VERIFY' | 'WEBHOOK' | 'RECONCILIATION';
  actorType: 'SYSTEM' | 'WEBHOOK';
  subscriptionId?: mongoose.Types.ObjectId | string;
  currentStatus?: SubscriptionStatus;
  reason: string;
  extraMetadata?: Record<string, unknown>;
}): Promise<void> {
  const maskedEmail = maskEmailForLogs(params.actorEmail ?? 'system@vyonex.local');
  const expectedMasked = maskRazorpayIdentifier(params.expectedCustomerId);
  const actualMasked = maskRazorpayIdentifier(params.actualCustomerId);
  const subMasked = maskRazorpayIdentifier(params.providerSubscriptionId);

  logger.warn('Blocked Razorpay customer ownership mismatch', {
    userId: params.userId,
    actorEmailMasked: maskedEmail,
    action: params.action,
    source: params.source,
    expectedCustomerMasked: expectedMasked,
    actualCustomerMasked: actualMasked,
    providerSubscriptionMasked: subMasked,
  });

  await AdminAuditLogModel.create({
    actorId: new mongoose.Types.ObjectId(params.userId),
    actorEmail: maskedEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    metadata: {
      source: params.source,
      expectedCustomerId: expectedMasked,
      actualCustomerId: actualMasked,
      providerSubscriptionId: subMasked,
      reason: params.reason,
      ...(params.extraMetadata ?? {}),
    },
  });

  if (params.subscriptionId && params.currentStatus) {
    await SubscriptionStatusHistoryModel.create({
      subscriptionId: params.subscriptionId,
      userId: params.userId,
      fromStatus: params.currentStatus,
      toStatus: params.currentStatus,
      reason: params.reason,
      actorType: params.actorType,
      metadata: {
        expectedCustomerId: expectedMasked,
        actualCustomerId: actualMasked,
        providerSubscriptionId: subMasked,
        ...(params.extraMetadata ?? {}),
      },
    });
  }
}

async function resolveAndPersistVerifiedCustomer(userId: string): Promise<{
  customerId: string;
  customerPrefill: { name: string; email: string; contact?: string };
}> {
  const user = await UserModel.findById(userId)
    .select('fullName email phoneNumber status deletionRequestedAt razorpayCustomerId')
    .lean();

  if (!user) {
    throw new NotFoundError('User not found', 'USER_NOT_FOUND');
  }
  if (user.status !== 'ACTIVE' || user.deletionRequestedAt) {
    throw new ForbiddenError(
      'Only active accounts can initialize Razorpay subscription billing',
      'ACCOUNT_NOT_ELIGIBLE',
    );
  }
  const cleanEmail = user.email?.trim().toLowerCase();
  if (!cleanEmail) {
    throw new BadRequestError(
      'Account email is required before creating a Razorpay customer',
      'USER_EMAIL_REQUIRED',
    );
  }

  const customerPrefill = {
    name: user.fullName.trim(),
    email: cleanEmail,
    ...(user.phoneNumber?.trim() ? { contact: user.phoneNumber.trim() } : {}),
  };

  const gw = getRazorpayGateway();

  // Case 1: User already has a stored Razorpay customer ID — verify DB exclusivity & gateway ownership notes
  if (user.razorpayCustomerId?.trim()) {
    const storedCustomerId = user.razorpayCustomerId.trim();
    const otherUserOwningCustomer = await UserModel.exists({
      _id: { $ne: user._id },
      razorpayCustomerId: storedCustomerId,
    });
    if (otherUserOwningCustomer) {
      await recordCustomerOwnershipMismatchAudit({
        userId,
        actorEmail: cleanEmail,
        action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        targetType: 'USER',
        targetId: userId,
        expectedCustomerId: storedCustomerId,
        actualCustomerId: storedCustomerId,
        source: 'CUSTOMER_RESOLUTION',
        actorType: 'SYSTEM',
        reason: 'Stored Razorpay customer ID is already claimed by another VYONEX user',
      });
      throw new ConflictError(
        'Razorpay customer association belongs to another account',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }

    const existingCust = await gw.fetchCustomer(storedCustomerId);
    const ownerNote = String(existingCust?.notes?.vyonexUserId ?? '').trim();
    if (!existingCust?.id || existingCust.id !== storedCustomerId || ownerNote !== userId) {
      await recordCustomerOwnershipMismatchAudit({
        userId,
        actorEmail: cleanEmail,
        action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        targetType: 'USER',
        targetId: userId,
        expectedCustomerId: storedCustomerId,
        actualCustomerId: existingCust?.id,
        source: 'CUSTOMER_RESOLUTION',
        actorType: 'SYSTEM',
        reason: 'Stored Razorpay customer ownership metadata does not match authenticated user',
      });
      throw new ForbiddenError(
        'Stored Razorpay customer ownership verification failed',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }

    return { customerId: storedCustomerId, customerPrefill };
  }

  // Case 2: No stored Razorpay customer ID yet — create strictly for this authenticated VYONEX user
  let createdCust;
  try {
    createdCust = await gw.createCustomer({
      name: customerPrefill.name,
      email: customerPrefill.email,
      contact: customerPrefill.contact,
      failExisting: true,
      notes: { vyonexUserId: userId },
    });
  } catch (err) {
    if (!isDuplicateCustomerGatewayError(err)) {
      throw err;
    }

    // Recovery ONLY if Razorpay already created a customer whose stored vyonexUserId note belongs to THIS exact user
    const candidate = await gw.createCustomer({
      name: customerPrefill.name,
      email: customerPrefill.email,
      contact: customerPrefill.contact,
      failExisting: false,
      notes: { vyonexUserId: userId },
    });
    const candidateOwner = String(candidate?.notes?.vyonexUserId ?? '').trim();
    const otherUserOwnsCandidate = candidate?.id
      ? await UserModel.exists({ _id: { $ne: user._id }, razorpayCustomerId: candidate.id })
      : null;

    if (!candidate?.id || candidateOwner !== userId || otherUserOwnsCandidate) {
      await recordCustomerOwnershipMismatchAudit({
        userId,
        actorEmail: cleanEmail,
        action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        targetType: 'USER',
        targetId: userId,
        actualCustomerId: candidate?.id,
        source: 'CUSTOMER_RESOLUTION',
        actorType: 'SYSTEM',
        reason:
          'Refused to reuse existing Razorpay customer matching email/contact without matching vyonexUserId ownership',
      });
      throw new ConflictError(
        'Existing Razorpay customer does not belong to this VYONEX account',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }

    createdCust = candidate;
  }

  if (!createdCust?.id) {
    throw new BadRequestError(
      'Razorpay did not return a valid customer identifier',
      'RAZORPAY_CUSTOMER_INVALID',
    );
  }

  const createdOwnerNote = String(createdCust.notes?.vyonexUserId ?? '').trim();
  if (createdOwnerNote && createdOwnerNote !== userId) {
    await recordCustomerOwnershipMismatchAudit({
      userId,
      actorEmail: cleanEmail,
      action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      targetType: 'USER',
      targetId: userId,
      actualCustomerId: createdCust.id,
      source: 'CUSTOMER_RESOLUTION',
      actorType: 'SYSTEM',
      reason: 'Gateway returned a customer bound to a different VYONEX user',
    });
    throw new ConflictError(
      'Razorpay customer belongs to a different VYONEX account',
      'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    );
  }

  try {
    const claimed = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { razorpayCustomerId: { $exists: false } },
          { razorpayCustomerId: null },
          { razorpayCustomerId: '' },
        ],
      },
      { $set: { razorpayCustomerId: createdCust.id } },
      { new: true },
    ).select('razorpayCustomerId');

    if (claimed?.razorpayCustomerId === createdCust.id) {
      return { customerId: createdCust.id, customerPrefill };
    }

    // Another concurrent worker persisted a customer ID first — verify and return that authoritative mapping
    const winner = await UserModel.findById(user._id).select('razorpayCustomerId').lean();
    const winnerCustomerId = winner?.razorpayCustomerId?.trim();
    if (!winnerCustomerId) {
      throw new ConflictError(
        'Unable to lock Razorpay customer mapping for user',
        'RAZORPAY_CUSTOMER_CONFLICT',
      );
    }
    const verifiedWinner = await gw.fetchCustomer(winnerCustomerId);
    if (String(verifiedWinner?.notes?.vyonexUserId ?? '').trim() !== userId) {
      await recordCustomerOwnershipMismatchAudit({
        userId,
        actorEmail: cleanEmail,
        action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        targetType: 'USER',
        targetId: userId,
        expectedCustomerId: winnerCustomerId,
        actualCustomerId: verifiedWinner?.id,
        source: 'CUSTOMER_RESOLUTION',
        actorType: 'SYSTEM',
        reason: 'Concurrent Razorpay customer mapping failed ownership verification',
      });
      throw new ForbiddenError(
        'Concurrent Razorpay customer ownership verification failed',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }

    return { customerId: winnerCustomerId, customerPrefill };
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
      await recordCustomerOwnershipMismatchAudit({
        userId,
        actorEmail: cleanEmail,
        action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        targetType: 'USER',
        targetId: userId,
        actualCustomerId: createdCust.id,
        source: 'CUSTOMER_RESOLUTION',
        actorType: 'SYSTEM',
        reason: 'Blocked duplicate assignment of a Razorpay customer ID already owned by another user',
      });
      throw new ConflictError(
        'Razorpay customer ID is already linked to another VYONEX account',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }
    throw err;
  }
}

export async function resolveVerifiedRazorpayCustomerForUser(userId: string): Promise<{
  customerId: string;
  customerPrefill: { name: string; email: string; contact?: string };
}> {
  const existingFlight = inFlightCustomerResolutions.get(userId);
  if (existingFlight) {
    return existingFlight;
  }

  const flightPromise = resolveAndPersistVerifiedCustomer(userId).finally(() => {
    if (inFlightCustomerResolutions.get(userId) === flightPromise) {
      inFlightCustomerResolutions.delete(userId);
    }
  });

  inFlightCustomerResolutions.set(userId, flightPromise);
  return flightPromise;
}

export async function getAuthenticatedUserCheckoutPrefill(userId: string): Promise<{
  name: string;
  email: string;
  contact?: string;
} | undefined> {
  const user = await UserModel.findById(userId).select('fullName email phoneNumber').lean();
  if (!user?.email) return undefined;
  return {
    name: user.fullName.trim(),
    email: user.email.trim().toLowerCase(),
    ...(user.phoneNumber?.trim() ? { contact: user.phoneNumber.trim() } : {}),
  };
}

export async function verifySubscriptionCustomerOwnership(params: {
  userId: string;
  subscriptionId: mongoose.Types.ObjectId | string;
  currentStatus: SubscriptionStatus;
  storedSubCustomerId?: string;
  incomingSubCustomerId?: string;
  incomingPayCustomerId?: string;
  providerSubscriptionId?: string;
  source: 'CHECKOUT_VERIFY' | 'WEBHOOK' | 'RECONCILIATION';
  verifyGatewayOwnershipWhenUnset?: boolean;
}): Promise<{ verifiedCustomerId?: string }> {
  const subCust = params.incomingSubCustomerId?.trim();
  const payCust = params.incomingPayCustomerId?.trim();

  const user = await UserModel.findById(params.userId)
    .select('razorpayCustomerId email')
    .lean();
  const storedSubCust = params.storedSubCustomerId?.trim();
  const userCust = user?.razorpayCustomerId?.trim();
  const expectedCustomerId = storedSubCust || userCust;
  const auditAction =
    params.source === 'CHECKOUT_VERIFY'
      ? 'RAZORPAY_CHECKOUT_CUSTOMER_MISMATCH'
      : params.source === 'RECONCILIATION'
        ? 'RAZORPAY_RECONCILIATION_CUSTOMER_MISMATCH'
        : 'RAZORPAY_WEBHOOK_CUSTOMER_MISMATCH';
  const actorType = params.source === 'WEBHOOK' ? 'WEBHOOK' : 'SYSTEM';

  if (storedSubCust && userCust && storedSubCust !== userCust) {
    await recordCustomerOwnershipMismatchAudit({
      userId: params.userId,
      actorEmail: user?.email,
      action: auditAction,
      targetType: 'SUBSCRIPTION',
      targetId: params.subscriptionId.toString(),
      expectedCustomerId: userCust,
      actualCustomerId: storedSubCust,
      providerSubscriptionId: params.providerSubscriptionId,
      source: params.source,
      actorType,
      subscriptionId: params.subscriptionId,
      currentStatus: params.currentStatus,
      reason: 'Subscription customer ID conflicts with authenticated user Razorpay customer ID',
    });
    throw new ConflictError(
      'Subscription customer ID does not match the user Razorpay customer mapping',
      'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    );
  }

  if (subCust && payCust && subCust !== payCust) {
    await recordCustomerOwnershipMismatchAudit({
      userId: params.userId,
      actorEmail: user?.email,
      action: auditAction,
      targetType: 'SUBSCRIPTION',
      targetId: params.subscriptionId.toString(),
      expectedCustomerId: subCust,
      actualCustomerId: payCust,
      providerSubscriptionId: params.providerSubscriptionId,
      source: params.source,
      actorType,
      subscriptionId: params.subscriptionId,
      currentStatus: params.currentStatus,
      reason: 'Razorpay payment customer ID does not match subscription customer ID',
    });
    throw new ConflictError(
      'Razorpay payment customer ID does not match subscription customer ownership',
      'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    );
  }

  const incomingCustomerId = subCust || payCust;
  if (incomingCustomerId && expectedCustomerId && incomingCustomerId !== expectedCustomerId) {
    await recordCustomerOwnershipMismatchAudit({
      userId: params.userId,
      actorEmail: user?.email,
      action: auditAction,
      targetType: 'SUBSCRIPTION',
      targetId: params.subscriptionId.toString(),
      expectedCustomerId,
      actualCustomerId: incomingCustomerId,
      providerSubscriptionId: params.providerSubscriptionId,
      source: params.source,
      actorType,
      subscriptionId: params.subscriptionId,
      currentStatus: params.currentStatus,
      reason: `Rejected ${params.source.toLowerCase()} due to mismatched Razorpay customer ID`,
    });
    throw new ConflictError(
      'Razorpay customer ID does not match the authenticated subscription owner',
      'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    );
  }

  const customerToCheck = incomingCustomerId || expectedCustomerId;
  if (!customerToCheck) {
    return { verifiedCustomerId: undefined };
  }

  const [otherUserOwning, otherSubOwning] = await Promise.all([
    UserModel.exists({ _id: { $ne: params.userId }, razorpayCustomerId: customerToCheck }),
    SubscriptionModel.exists({ userId: { $ne: params.userId }, providerCustomerId: customerToCheck }),
  ]);

  if (otherUserOwning || otherSubOwning) {
    await recordCustomerOwnershipMismatchAudit({
      userId: params.userId,
      actorEmail: user?.email,
      action: auditAction,
      targetType: 'SUBSCRIPTION',
      targetId: params.subscriptionId.toString(),
      expectedCustomerId,
      actualCustomerId: customerToCheck,
      providerSubscriptionId: params.providerSubscriptionId,
      source: params.source,
      actorType,
      subscriptionId: params.subscriptionId,
      currentStatus: params.currentStatus,
      reason: 'Rejected Razorpay customer ID already linked to another VYONEX account',
    });
    throw new ConflictError(
      'Razorpay customer ID belongs to another VYONEX account',
      'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    );
  }

  if (!incomingCustomerId) {
    return { verifiedCustomerId: expectedCustomerId };
  }

  if (params.verifyGatewayOwnershipWhenUnset && !expectedCustomerId) {
    const gwCust = await getRazorpayGateway().fetchCustomer(incomingCustomerId);
    const ownerNote = String(gwCust?.notes?.vyonexUserId ?? '').trim();
    if (!ownerNote || ownerNote !== params.userId) {
      await recordCustomerOwnershipMismatchAudit({
        userId: params.userId,
        actorEmail: user?.email,
        action: auditAction,
        targetType: 'SUBSCRIPTION',
        targetId: params.subscriptionId.toString(),
        actualCustomerId: incomingCustomerId,
        providerSubscriptionId: params.providerSubscriptionId,
        source: params.source,
        actorType,
        subscriptionId: params.subscriptionId,
        currentStatus: params.currentStatus,
        reason: 'Gateway customer metadata belongs to a different VYONEX account',
      });
      throw new ConflictError(
        'Razorpay customer metadata belongs to another VYONEX account',
        'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
      );
    }
  }

  return { verifiedCustomerId: incomingCustomerId };
}
