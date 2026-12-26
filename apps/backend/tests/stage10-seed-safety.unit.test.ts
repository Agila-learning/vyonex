import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as workerCoordinator from '../src/common/workers/workerCoordinator';
import * as databaseConfig from '../src/config/database';
import * as envConfig from '../src/config/env';
import { logger } from '../src/config/logger';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { roleService } from '../src/modules/roles/role.service';
import { DEFAULT_ROLE_SEEDS } from '../src/modules/roles/role.types';
import { UserModel } from '../src/modules/users/user.model';
import { runSeed, SUPER_ADMIN_BOOTSTRAP_LEASE_KEY } from '../src/scripts/seed';

interface MockUserRecord {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
  passwordHash: string;
  roles: string[];
  activeRole: string;
  status: string;
  isVerified: boolean;
  isEmailVerified: boolean;
  onboardingCompleted: boolean;
  preferredLanguage: string;
  authProviders: string[];
}

interface MockRoleRecord {
  key: string;
  name: string;
  description: string;
  isSystem: boolean;
  isAdminRole: boolean;
  permissions: string[];
}

interface MockLeaseRecord {
  leaseKey: string;
  ownerInstanceId: string;
  leaseUntil: Date;
}

describe('VYONEX Stage 10: Staging Seed Safety & Bootstrap Lock Unit Tests', () => {
  let mockDbName: string;
  let mockEnvOverrides: Partial<ReturnType<typeof envConfig.getEnv>>;
  let usersStore: MockUserRecord[];
  let rolesStore: Map<string, MockRoleRecord>;
  let permissionsStore: Map<string, Record<string, unknown>>;
  let auditLogsStore: Record<string, unknown>[];
  let leasesStore: Map<string, MockLeaseRecord>;
  let capturedRoleUpdates: Array<{ filter: unknown; update: unknown; options: unknown }>;
  let originalDbNameDescriptor: PropertyDescriptor | undefined;

  const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

  function buildMockEnv(
    overrides: Partial<ReturnType<typeof envConfig.getEnv>> = {},
  ): ReturnType<typeof envConfig.getEnv> {
    return {
      NODE_ENV: 'staging',
      INSTANCE_ID: 'test-instance-1',
      PORT: 5000,
      MONGODB_URI: 'mongodb://mocked-unused-uri/vyonex_staging',
      SEED_ADMIN_EMAIL: 'superadmin@vyonex.in',
      SEED_ADMIN_PASSWORD: 'Vx!9kLm#2pQz8$wN4',
      SEED_ADMIN_NAME: 'VYONEX Staging Super Admin',
      ADMIN_MFA_REQUIRED: true,
      ...overrides,
    } as ReturnType<typeof envConfig.getEnv>;
  }

  function applyMongoRoleUpdate(
    filter: { key: string },
    update: {
      $setOnInsert?: Partial<MockRoleRecord>;
      $addToSet?: { permissions?: { $each?: string[] } };
    },
  ): void {
    let existing = rolesStore.get(filter.key);
    if (!existing && update.$setOnInsert) {
      existing = {
        key: filter.key,
        name: update.$setOnInsert.name ?? filter.key,
        description: update.$setOnInsert.description ?? '',
        isSystem: Boolean(update.$setOnInsert.isSystem),
        isAdminRole: Boolean(update.$setOnInsert.isAdminRole),
        permissions: [],
      };
      rolesStore.set(filter.key, existing);
    }
    if (existing && update.$addToSet?.permissions?.$each) {
      const merged = new Set(existing.permissions);
      for (const perm of update.$addToSet.permissions.$each) {
        merged.add(perm);
      }
      existing.permissions = Array.from(merged);
    }
  }

  beforeEach(() => {
    mockDbName = 'vyonex_staging';
    mockEnvOverrides = buildMockEnv();
    process.env.NODE_ENV = 'staging';

    usersStore = [];
    rolesStore = new Map();
    permissionsStore = new Map();
    auditLogsStore = [];
    leasesStore = new Map();
    capturedRoleUpdates = [];

    originalDbNameDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'name');
    Object.defineProperty(mongoose.connection, 'name', {
      get: () => mockDbName,
      configurable: true,
    });

    vi.spyOn(envConfig, 'getEnv').mockImplementation(() =>
      buildMockEnv(mockEnvOverrides),
    );
    vi.spyOn(databaseConfig, 'connectDatabase').mockResolvedValue(mongoose);
    vi.spyOn(databaseConfig, 'disconnectDatabase').mockResolvedValue(undefined);

    vi.spyOn(PermissionModel, 'updateOne').mockImplementation((async (
      filter: { key: string },
      update: { $setOnInsert?: Record<string, unknown> },
    ) => {
      if (!permissionsStore.has(filter.key)) {
        permissionsStore.set(filter.key, update.$setOnInsert ?? { key: filter.key });
      }
      return { acknowledged: true, matchedCount: 1, modifiedCount: 0 } as never;
    }) as never);

    vi.spyOn(RoleModel, 'updateOne').mockImplementation((async (
      filter: { key: string },
      update: {
        $setOnInsert?: Partial<MockRoleRecord>;
        $addToSet?: { permissions?: { $each?: string[] } };
      },
      options?: unknown,
    ) => {
      capturedRoleUpdates.push({ filter, update, options });
      applyMongoRoleUpdate(filter, update);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1 } as never;
    }) as never);

    vi.spyOn(UserModel, 'countDocuments').mockImplementation((async (filter: {
      roles?: string;
    }) => {
      if (filter?.roles) {
        return usersStore.filter((u) => u.roles.includes(filter.roles!)).length;
      }
      return usersStore.length;
    }) as never);

    vi.spyOn(UserModel, 'findOne').mockImplementation((async (filter: { email?: string }) => {
      if (filter?.email) {
        return usersStore.find((u) => u.email === filter.email) ?? null;
      }
      return null;
    }) as never);

    vi.spyOn(UserModel, 'create').mockImplementation((async (doc: Omit<MockUserRecord, '_id'>) => {
      const created: MockUserRecord = {
        ...doc,
        _id: new mongoose.Types.ObjectId(),
      };
      usersStore.push(created);
      return created as never;
    }) as never);

    vi.spyOn(AdminAuditLogModel, 'create').mockImplementation((async (
      doc: Record<string, unknown>,
    ) => {
      auditLogsStore.push(doc);
      return doc as never;
    }) as never);

    // Simulate atomic single-row lease acquisition/release via WorkerLeaseModel
    vi.spyOn(workerCoordinator.WorkerLeaseModel, 'findOneAndUpdate').mockImplementation((async (
      filter: {
        leaseKey: string;
        $or?: Array<{ leaseUntil?: { $lte?: Date }; ownerInstanceId?: string }>;
      },
      update: { $set: { ownerInstanceId: string; leaseUntil: Date } },
    ) => {
      const now = filter.$or?.[0]?.leaseUntil?.$lte ?? new Date();
      const targetOwner = filter.$or?.[1]?.ownerInstanceId;
      const existing = leasesStore.get(filter.leaseKey);

      if (existing) {
        const isExpired = existing.leaseUntil <= now;
        const isSameOwner = targetOwner !== undefined && existing.ownerInstanceId === targetOwner;
        if (!isExpired && !isSameOwner) {
          const dupErr = Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
          throw dupErr;
        }
      }

      const updated: MockLeaseRecord = {
        leaseKey: filter.leaseKey,
        ownerInstanceId: update.$set.ownerInstanceId,
        leaseUntil: update.$set.leaseUntil,
      };
      leasesStore.set(filter.leaseKey, updated);
      return updated as never;
    }) as never);

    vi.spyOn(workerCoordinator.WorkerLeaseModel, 'deleteOne').mockImplementation((async (
      filter: { leaseKey: string; ownerInstanceId?: string },
    ) => {
      const existing = leasesStore.get(filter.leaseKey);
      if (existing && (!filter.ownerInstanceId || existing.ownerInstanceId === filter.ownerInstanceId)) {
        leasesStore.delete(filter.leaseKey);
        return { acknowledged: true, deletedCount: 1 } as never;
      }
      return { acknowledged: true, deletedCount: 0 } as never;
    }) as never);
  });

  afterEach(() => {
    if (originalDbNameDescriptor) {
      Object.defineProperty(mongoose.connection, 'name', originalDbNameDescriptor);
    }
    if (ORIGINAL_NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    }
    vi.restoreAllMocks();
  });

  it('1. unconditionally rejects NODE_ENV=production before opening a database connection', async () => {
    process.env.NODE_ENV = 'production';
    mockEnvOverrides = { NODE_ENV: 'production' };

    await expect(runSeed()).rejects.toThrow(/production environment/i);
    expect(databaseConfig.connectDatabase).not.toHaveBeenCalled();
    expect(databaseConfig.disconnectDatabase).not.toHaveBeenCalled();
    expect(usersStore).toHaveLength(0);
  });

  it('2. rejects wrong databases in staging (vyonex_dev / vyonex_test) and disconnects before any write', async () => {
    for (const wrongDb of ['vyonex_dev', 'vyonex_test', 'vyonex_prod']) {
      mockDbName = wrongDb;

      await expect(runSeed()).rejects.toThrow(new RegExp(`expected database "vyonex_staging".*${wrongDb}`));
      expect(databaseConfig.disconnectDatabase).toHaveBeenCalled();
      expect(PermissionModel.updateOne).not.toHaveBeenCalled();
      expect(RoleModel.updateOne).not.toHaveBeenCalled();
      expect(UserModel.create).not.toHaveBeenCalled();
      expect(workerCoordinator.WorkerLeaseModel.findOneAndUpdate).not.toHaveBeenCalled();
    }
  });

  it('3. accepts exact vyonex_staging DB, creates initial Super Admin, and redacts secret from logs', async () => {
    const infoSpy = vi.spyOn(logger, 'info');
    mockDbName = 'vyonex_staging';

    await runSeed();

    expect(usersStore).toHaveLength(1);
    expect(usersStore[0].email).toBe('superadmin@vyonex.in');
    expect(usersStore[0].roles).toEqual(['SUPER_ADMIN']);
    expect(await bcrypt.compare('Vx!9kLm#2pQz8$wN4', usersStore[0].passwordHash)).toBe(true);
    expect(auditLogsStore).toHaveLength(1);
    expect(leasesStore.has(SUPER_ADMIN_BOOTSTRAP_LEASE_KEY)).toBe(false);
    expect(databaseConfig.disconnectDatabase).toHaveBeenCalledTimes(1);

    const serializedLogs = JSON.stringify(infoSpy.mock.calls);
    expect(serializedLogs).not.toContain('Vx!9kLm#2pQz8$wN4');
    expect(serializedLogs).not.toContain(usersStore[0].passwordHash);
  });

  it('4. fails loudly when SEED_ADMIN_EMAIL is missing in staging and no Super Admin exists', async () => {
    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_EMAIL: undefined,
    };

    await expect(runSeed()).rejects.toThrow(/SEED_ADMIN_EMAIL is required in staging/i);
    expect(usersStore).toHaveLength(0);
    expect(leasesStore.has(SUPER_ADMIN_BOOTSTRAP_LEASE_KEY)).toBe(false);
    expect(databaseConfig.disconnectDatabase).toHaveBeenCalledTimes(1);
  });

  it('5. rejects missing SEED_ADMIN_PASSWORD, invalid email format, and weak passwords in staging', async () => {
    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_PASSWORD: '',
    };
    await expect(runSeed()).rejects.toThrow(/SEED_ADMIN_PASSWORD is required in staging/i);

    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_EMAIL: 'not-an-email',
    };
    await expect(runSeed()).rejects.toThrow(/valid email address/i);

    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_PASSWORD: 'weak',
    };
    await expect(runSeed()).rejects.toThrow(/must be >= 12 chars/i);

    expect(usersStore).toHaveLength(0);
  });

  it('6. is idempotent across repeated sequential runs and creates only one Super Admin', async () => {
    await runSeed();
    expect(usersStore).toHaveLength(1);

    // Second run with no credentials needed once admin exists
    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_EMAIL: undefined,
      SEED_ADMIN_PASSWORD: undefined,
    };
    await runSeed();

    expect(usersStore).toHaveLength(1);
    expect(UserModel.create).toHaveBeenCalledTimes(1);
    expect(auditLogsStore).toHaveLength(1);
  });

  it('7. never overwrites an existing Super Admin password hash on subsequent runs', async () => {
    await runSeed();
    const originalHash = usersStore[0].passwordHash;

    mockEnvOverrides = {
      ...buildMockEnv(),
      SEED_ADMIN_PASSWORD: 'Zx@7rTy$4nBv2!mQ9',
    };
    await runSeed();

    expect(usersStore).toHaveLength(1);
    expect(usersStore[0].passwordHash).toBe(originalHash);
    expect(await bcrypt.compare('Vx!9kLm#2pQz8$wN4', usersStore[0].passwordHash)).toBe(true);
    expect(await bcrypt.compare('Zx@7rTy$4nBv2!mQ9', usersStore[0].passwordHash)).toBe(false);
  });

  it('8. preserves existing non-admin users and rejects collision with non-admin email', async () => {
    const existingMember: MockUserRecord = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Existing Member',
      email: 'superadmin@vyonex.in',
      passwordHash: 'existing-member-hash',
      roles: ['PROJECT_OWNER'],
      activeRole: 'PROJECT_OWNER',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    };
    usersStore.push(existingMember);

    await expect(runSeed()).rejects.toThrow(/already registered to a non-admin account/i);
    expect(usersStore).toHaveLength(1);
    expect(usersStore[0].roles).toEqual(['PROJECT_OWNER']);
    expect(usersStore[0].passwordHash).toBe('existing-member-hash');
  });

  it('9. preserves custom SUPER_ADMIN permissions via $addToSet instead of $set overwrite', async () => {
    rolesStore.set('SUPER_ADMIN', {
      key: 'SUPER_ADMIN',
      name: 'Super Admin',
      description: 'Existing role',
      isSystem: true,
      isAdminRole: true,
      permissions: ['CUSTOM_STAGING_OVERRIDE_PERM'],
    });

    await roleService.ensureDefaultRolesAndPermissions();

    const superAdminUpdate = capturedRoleUpdates.find(
      (entry) => (entry.filter as { key: string }).key === 'SUPER_ADMIN',
    );
    expect(superAdminUpdate).toBeDefined();
    expect((superAdminUpdate?.update as Record<string, unknown>).$set).toBeUndefined();
    expect((superAdminUpdate?.update as Record<string, unknown>).$addToSet).toBeDefined();

    const updatedRole = rolesStore.get('SUPER_ADMIN');
    const superAdminDefaults = DEFAULT_ROLE_SEEDS.find((r) => r.key === 'SUPER_ADMIN')?.permissions ?? [];
    expect(superAdminDefaults.length).toBeGreaterThan(0);
    expect(updatedRole?.permissions).toContain('CUSTOM_STAGING_OVERRIDE_PERM');
    for (const perm of superAdminDefaults) {
      expect(updatedRole?.permissions).toContain(perm);
    }
  });

  it('10. prevents concurrent Super Admin bootstrap races with atomic distributed locking', async () => {
    // Pause slightly during bcrypt/check so two concurrent invocations overlap inside the lock window
    const origCount = UserModel.countDocuments.getMockImplementation()!;
    vi.spyOn(UserModel, 'countDocuments').mockImplementation((async (filter: unknown) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return origCount(filter as never);
    }) as never);

    const results = await Promise.allSettled([runSeed(), runSeed()]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0].reason)).toMatch(/Could not acquire Super Admin bootstrap distributed lock/i);
    expect(usersStore.filter((u) => u.roles.includes('SUPER_ADMIN'))).toHaveLength(1);
    expect(leasesStore.has(SUPER_ADMIN_BOOTSTRAP_LEASE_KEY)).toBe(false);
  });

  it('11. fails closed if distributed lock cannot be acquired due to lock error or contention', async () => {
    vi.spyOn(workerCoordinator, 'acquireDistributedLease').mockRejectedValueOnce(
      new Error('MongoDB lease collection write refused'),
    );

    await expect(runSeed()).rejects.toThrow(/Failed to acquire Super Admin bootstrap distributed lock/i);
    expect(UserModel.countDocuments).not.toHaveBeenCalled();
    expect(UserModel.create).not.toHaveBeenCalled();
    expect(databaseConfig.disconnectDatabase).toHaveBeenCalledTimes(1);
  });

  it('12. always releases distributed lock in finally even if Super Admin creation fails', async () => {
    const releaseSpy = vi.spyOn(workerCoordinator, 'releaseDistributedLease');
    vi.spyOn(UserModel, 'create').mockRejectedValueOnce(new Error('Simulated write failure'));

    await expect(runSeed()).rejects.toThrow('Simulated write failure');
    expect(releaseSpy).toHaveBeenCalledWith(
      SUPER_ADMIN_BOOTSTRAP_LEASE_KEY,
      expect.stringContaining('test-instance-1:seed-'),
    );
    expect(leasesStore.has(SUPER_ADMIN_BOOTSTRAP_LEASE_KEY)).toBe(false);
    expect(databaseConfig.disconnectDatabase).toHaveBeenCalledTimes(1);
  });
});
