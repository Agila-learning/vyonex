import bcrypt from 'bcryptjs';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';
import { RoleModel } from '../modules/roles/role.model';
import { roleService } from '../modules/roles/role.service';
import { DEFAULT_ROLE_SEEDS } from '../modules/roles/role.types';
import { UserModel } from '../modules/users/user.model';

async function runSeed(): Promise<void> {
  const env = getEnv();
  await connectDatabase();

  await roleService.ensureDefaultRolesAndPermissions();
  for (const roleSeed of DEFAULT_ROLE_SEEDS) {
    await RoleModel.updateOne(
      { key: roleSeed.key },
      { $addToSet: { permissions: { $each: roleSeed.permissions } } },
    );
  }
  logger.info('Default roles and permissions seeded successfully');

  if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
    const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
    const existing = await UserModel.findOne({ email });

    if (existing) {
      if (!existing.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
        existing.roles.push(ACCOUNT_ROLES.SUPER_ADMIN);
        existing.activeRole = ACCOUNT_ROLES.SUPER_ADMIN;
        await existing.save();
        logger.info('Promoted configured seed admin account with SUPER_ADMIN role', { email });
      } else {
        logger.info('Configured seed admin account already exists', { email });
      }
    } else {
      const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
      await UserModel.create({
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
      logger.info('Created initial Super Admin account from environment config', { email });
    }
  } else {
    logger.info(
      'Skipped Super Admin creation (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env to seed an admin)',
    );
  }

  await disconnectDatabase();
}

runSeed().catch(async (err) => {
  logger.error('Seed script failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  await disconnectDatabase();
  process.exit(1);
});
