import {
  ACCOUNT_ROLES,
  AccountRole,
  AccountStatus,
  AdminAuditLogEntry,
  AdminDashboardSummary,
  PaginatedResponse,
  PermissionKey,
  RoleDefinition,
  UserProfile,
} from '@vyonex/shared-types';
import { AdminUpdateUserInput } from '@vyonex/validation';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { RefreshTokenModel } from '../auth/refreshToken.model';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { rewardReferralService } from '../rewards/services/rewardReferral.service';
import { notificationService } from '../notifications/notification.service';
import { RoleModel } from '../roles/role.model';
import { toRoleDTO } from '../roles/role.service';
import { UserModel } from '../users/user.model';
import { toUserProfileDTO } from '../users/user.types';
import { AdminAuditLogModel } from './adminAuditLog.model';
import { toAuditLogDTO } from './admin.types';

export interface AuditActor {
  userId: string;
  email: string;
  ipAddress?: string;
}

export function assertNotSelfTargetedPrivilegeChange(
  actor: AuditActor,
  resolvedTargetUserId: string,
  suspended: boolean,
  privilegeLabel: string,
): void {
  if (suspended && actor.userId.toLowerCase() === resolvedTargetUserId.toLowerCase()) {
    throw new BadRequestError(
      `Super Admin cannot suspend ${privilegeLabel} for their own account`,
      'SELF_MODIFICATION_BLOCKED',
    );
  }
}

export const adminService = {
  async recordAuditLog(params: {
    actor: AuditActor;
    action: string;
    targetType: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await AdminAuditLogModel.create({
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata,
      ipAddress: params.actor.ipAddress,
    });
  },

  async getDashboardSummary(): Promise<AdminDashboardSummary> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      total,
      active,
      suspended,
      blocked,
      verified,
      newLast7Days,
      roleAgg,
      activeSessions,
      recentAuditEvents24h,
    ] = await Promise.all([
      UserModel.countDocuments(),
      UserModel.countDocuments({ status: 'ACTIVE' }),
      UserModel.countDocuments({ status: 'SUSPENDED' }),
      UserModel.countDocuments({ status: 'BLOCKED' }),
      UserModel.countDocuments({ isVerified: true }),
      UserModel.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      UserModel.aggregate<{ _id: AccountRole; count: number }>([
        { $unwind: '$roles' },
        { $group: { _id: '$roles', count: { $sum: 1 } } },
      ]),
      RefreshTokenModel.countDocuments({
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      }),
      AdminAuditLogModel.countDocuments({ createdAt: { $gte: twentyFourHoursAgo } }),
    ]);

    const byRole: Record<AccountRole, number> = {
      COMPANY_OWNER: 0,
      PROJECT_OWNER: 0,
      FREELANCER: 0,
      INFLUENCER: 0,
      SPONSOR: 0,
      CONTENT_CREATOR: 0,
      BRAND_ADVERTISER: 0,
      SPONSORSHIP_MANAGER: 0,
      MARKETING_PARTNER: 0,
      CAMPAIGN_MANAGER: 0,
      SUPER_ADMIN: 0,
    };

    for (const item of roleAgg) {
      if (item._id in byRole) {
        byRole[item._id] = item.count;
      }
    }

    return {
      users: {
        total,
        active,
        suspended,
        blocked,
        verified,
        newLast7Days,
        byRole,
      },
      security: {
        activeSessions,
        recentAuditEvents24h,
      },
      upcomingModules: {
        note: 'Phase 1 foundation active. Video, Project, Subscription, and Reward metrics activate in Milestones 2–6.',
        videosReady: false,
        projectsReady: false,
        subscriptionsReady: false,
        rewardsReady: false,
      },
    };
  },

  async listUsers(query: {
    page: number;
    limit: number;
    search?: string;
    role?: AccountRole;
    status?: AccountStatus;
  }): Promise<PaginatedResponse<UserProfile>> {
    const filter: Record<string, unknown> = {};

    if (query.role) {
      filter.roles = query.role;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ fullName: regex }, { email: regex }, { businessName: regex }];
    }

    const skip = (query.page - 1) * query.limit;

    const [users, total] = await Promise.all([
      UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      UserModel.countDocuments(filter),
    ]);

    return {
      items: users.map(toUserProfileDTO),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getUserById(userId: string): Promise<UserProfile> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    return toUserProfileDTO(user);
  },

  async updateUser(
    actor: AuditActor,
    userId: string,
    input: AdminUpdateUserInput,
  ): Promise<UserProfile> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const resolvedTargetUserId = user._id.toString();
    const isSelfTarget = actor.userId.toLowerCase() === resolvedTargetUserId.toLowerCase();

    if (
      isSelfTarget &&
      input.status &&
      (input.status === 'SUSPENDED' ||
        input.status === 'BLOCKED' ||
        input.status === 'PENDING_VERIFICATION')
    ) {
      throw new BadRequestError(
        'Super Admin cannot suspend, block, or mark their own account pending verification',
        'SELF_MODIFICATION_BLOCKED',
      );
    }

    if (
      isSelfTarget &&
      input.roles &&
      !input.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)
    ) {
      throw new BadRequestError(
        'Super Admin cannot remove SUPER_ADMIN role from their own account',
        'SELF_MODIFICATION_BLOCKED',
      );
    }

    const changes: Record<string, unknown> = {};

    if (input.fullName !== undefined && input.fullName !== user.fullName) {
      changes.fullName = { from: user.fullName, to: input.fullName };
      user.fullName = input.fullName;
    }

    if (input.status !== undefined && input.status !== user.status) {
      changes.status = { from: user.status, to: input.status };
      user.status = input.status;
    }

    if (input.isVerified !== undefined && input.isVerified !== user.isVerified) {
      changes.isVerified = { from: user.isVerified, to: input.isVerified };
      user.isVerified = input.isVerified;
    }

    if (input.roles !== undefined) {
      const uniqueRoles = Array.from(new Set(input.roles));
      changes.roles = { from: user.roles, to: uniqueRoles };
      user.roles = uniqueRoles;
      if (!uniqueRoles.includes(user.activeRole)) {
        user.activeRole = uniqueRoles[0];
      }
    }

    await user.save();

    if (input.isVerified === true && changes.isVerified) {
      await rewardPointsService
        .awardActivityPoints({
          userId: user._id.toString(),
          activitySource: 'PROFILE_VERIFIED',
          entityType: 'PROFILE',
          entityId: user._id.toString(),
          claimKey: `verified:${user._id.toString()}`,
          description: 'Official account verification completed',
          achievementCondition: 'PROFILE_VERIFIED',
          achievementAbsoluteValue: 1,
        })
        .catch(() => {});

      await rewardReferralService
        .qualifyReferralIfEligible({
          referredUserId: user._id.toString(),
          qualifyingActivitySummary: 'Account verified by administration',
          requireVerification: false,
        })
        .catch(() => {});
    }

    if (input.status === 'SUSPENDED' || input.status === 'BLOCKED') {
      await Promise.all([
        RefreshTokenModel.updateMany(
          { userId: user._id, revokedAt: { $exists: false } },
          { $set: { revokedAt: new Date(), revokedReason: `ADMIN_${input.status}` } },
        ),
        notificationService
          .deactivateAllUserPushTokens(user._id.toString(), `ADMIN_${input.status}`)
          .catch(() => {}),
      ]);
    }

    await this.recordAuditLog({
      actor,
      action: 'ADMIN_USER_UPDATED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: { changes, reason: input.reason },
    });

    return toUserProfileDTO(user);
  },

  async listAllRoles(): Promise<RoleDefinition[]> {
    const roles = await RoleModel.find().sort({ isAdminRole: -1, name: 1 });
    return roles.map(toRoleDTO);
  },

  async updateRolePermissions(
    actor: AuditActor,
    roleKey: AccountRole,
    permissions: PermissionKey[],
  ): Promise<RoleDefinition> {
    if (roleKey === ACCOUNT_ROLES.SUPER_ADMIN) {
      throw new ForbiddenError(
        'SUPER_ADMIN role permissions cannot be modified through this endpoint',
        'SUPER_ADMIN_ROLE_PROTECTED',
      );
    }

    const role = await RoleModel.findOne({ key: roleKey });
    if (!role) {
      throw new NotFoundError(`Role ${roleKey} not found`, 'ROLE_NOT_FOUND');
    }

    const uniquePerms = Array.from(new Set(permissions));
    const previousPermissions = [...role.permissions];
    role.permissions = uniquePerms;
    await role.save();

    await this.recordAuditLog({
      actor,
      action: 'ADMIN_ROLE_PERMISSIONS_UPDATED',
      targetType: 'ROLE',
      targetId: role.key,
      metadata: { previousCount: previousPermissions.length, updatedCount: uniquePerms.length },
    });

    return toRoleDTO(role);
  },

  async listAuditLogs(page: number, limit: number): Promise<PaginatedResponse<AdminAuditLogEntry>> {
    const skip = (page - 1) * limit;
    const [logs, total] = await Promise.all([
      AdminAuditLogModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      AdminAuditLogModel.countDocuments(),
    ]);

    return {
      items: logs.map(toAuditLogDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },
};
