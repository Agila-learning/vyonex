import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import {
  acquireDistributedLease,
  releaseDistributedLease,
} from '../common/workers/workerCoordinator';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';
import { AdminAuditLogModel } from '../modules/admin/adminAuditLog.model';
import { roleService } from '../modules/roles/role.service';
import { UserModel } from '../modules/users/user.model';

export const SUPER_ADMIN_BOOTSTRAP_LEASE_KEY = 'super_admin_bootstrap_seed';
const SUPER_ADMIN_BOOTSTRAP_LEASE_TTL_MS = 60_000;
const SUPER_ADMIN_BOOTSTRAP_RENEW_INTERVAL_MS = 20_000;

const WEAK_SEED_PASSWORDS = ['changemenow', 'password', 'admin123', 'replace_with', '12345678'];
const seedEmailSchema = z.string().trim().email();

function validateSeedAdminEmail(email: string): string {
  const parsed = seedEmailSchema.safeParse(email);
  if (!parsed.success) {
    throw new Error('SEED_ADMIN_EMAIL must be a valid email address');
  }
  return parsed.data.toLowerCase();
}

function validateSeedAdminPassword(password: string, envName: string): void {
  const lower = password.toLowerCase();
  if (WEAK_SEED_PASSWORDS.some((w) => lower.includes(w))) {
    throw new Error('SEED_ADMIN_PASSWORD contains a weak/placeholder value');
  }
  if (envName === 'staging' || envName === 'production') {
    const hasStrong =
      password.length >= 12 &&
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^A-Za-z0-9]/.test(password);
    if (!hasStrong) {
      throw new Error(
        `SEED_ADMIN_PASSWORD in ${envName} must be >= 12 chars with upper, lower, digit, and special character`,
      );
    }
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

export async function runSeed(): Promise<void> {
  if ((process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production') {
    throw new Error('Refusing to run seed script in production environment');
  }

  const env = getEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run seed script in production environment');
  }

  await connectDatabase();

  try {
    const connectedDbName = mongoose.connection.name;
    if (env.NODE_ENV === 'staging' && connectedDbName !== 'vyonex_staging') {
      throw new Error(
        `Staging seed aborted: expected database "vyonex_staging" but connected to "${connectedDbName || 'unknown'}"`,
      );
    }

    await roleService.ensureDefaultRolesAndPermissions();
    logger.info('Default roles and permissions seeded successfully');

    const lockOwnerId = `${env.INSTANCE_ID}:seed-${crypto.randomBytes(6).toString('hex')}`;
    let lockAcquired = false;

    try {
      lockAcquired = await acquireDistributedLease(
        SUPER_ADMIN_BOOTSTRAP_LEASE_KEY,
        SUPER_ADMIN_BOOTSTRAP_LEASE_TTL_MS,
        lockOwnerId,
      );
    } catch (err) {
      throw new Error(
        `Failed to acquire Super Admin bootstrap distributed lock: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (!lockAcquired) {
      throw new Error(
        'Could not acquire Super Admin bootstrap distributed lock; another seed process is currently running',
      );
    }

    const renewTimer = setInterval(() => {
      void acquireDistributedLease(
        SUPER_ADMIN_BOOTSTRAP_LEASE_KEY,
        SUPER_ADMIN_BOOTSTRAP_LEASE_TTL_MS,
        lockOwnerId,
      ).catch((err) => {
        logger.warn('Failed to renew Super Admin bootstrap distributed lock', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, SUPER_ADMIN_BOOTSTRAP_RENEW_INTERVAL_MS);
    if (typeof renewTimer.unref === 'function') {
      renewTimer.unref();
    }

    let bootstrapError: unknown;
    try {
      const existingSuperAdminCount = await UserModel.countDocuments({
        roles: ACCOUNT_ROLES.SUPER_ADMIN,
      });

      if (existingSuperAdminCount > 0) {
        logger.info('One-time Super Admin bootstrap already completed; skipping admin creation', {
          existingSuperAdminCount,
        });
      } else {
        const rawEmail = env.SEED_ADMIN_EMAIL?.trim() ?? '';
        const rawPassword = env.SEED_ADMIN_PASSWORD ?? '';

        if (env.NODE_ENV === 'staging') {
          if (!rawEmail) {
            throw new Error('SEED_ADMIN_EMAIL is required in staging when no Super Admin exists');
          }
          if (!rawPassword) {
            throw new Error(
              'SEED_ADMIN_PASSWORD is required in staging when no Super Admin exists',
            );
          }
        }

        if (rawEmail && rawPassword) {
          const email = validateSeedAdminEmail(rawEmail);
          validateSeedAdminPassword(rawPassword, env.NODE_ENV);

          const existingUser = await UserModel.findOne({ email });
          if (existingUser) {
            throw new Error(
              'Cannot bootstrap Super Admin using an email already registered to a non-admin account',
            );
          }

          const passwordHash = await bcrypt.hash(rawPassword, 12);
          const createdAdmin = await UserModel.create({
            fullName: env.SEED_ADMIN_NAME ?? 'VYONEX Super Admin',
            email,
            passwordHash,
            roles: [ACCOUNT_ROLES.SUPER_ADMIN],
            activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
            status: 'ACTIVE',
            isVerified: true,
            isEmailVerified: true,
            onboardingCompleted: true,
            preferredLanguage: 'English',
            authProviders: ['EMAIL'],
          });

          await AdminAuditLogModel.create({
            actorId: createdAdmin._id,
            actorEmail: createdAdmin.email,
            action: 'SUPER_ADMIN_BOOTSTRAP_SEEDED',
            targetType: 'USER',
            targetId: createdAdmin._id.toString(),
            metadata: {
              environment: env.NODE_ENV,
              mfaEnforced: env.ADMIN_MFA_REQUIRED,
            },
          });

          logger.info(
            'Created initial Super Admin account from environment config (secret redacted)',
            {
              maskedEmail: maskEmail(email),
              adminMfaRequired: env.ADMIN_MFA_REQUIRED,
            },
          );
        } else {
          logger.info(
            'Skipped Super Admin creation (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in env for first-time bootstrap)',
          );
        }
      }
    } catch (err) {
      bootstrapError = err;
      throw err;
    } finally {
      clearInterval(renewTimer);
      try {
        await releaseDistributedLease(SUPER_ADMIN_BOOTSTRAP_LEASE_KEY, lockOwnerId);
      } catch (releaseErr) {
        logger.error('Failed to release Super Admin bootstrap distributed lock', {
          error: releaseErr instanceof Error ? releaseErr.message : String(releaseErr),
        });
        if (!bootstrapError) {
          throw releaseErr;
        }
      }
    }
  } finally {
    await disconnectDatabase();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  runSeed().catch((err) => {
    logger.error('Seed script failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
