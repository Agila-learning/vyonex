import {
  ACCOUNT_ROLES,
  AccountRole,
  PermissionDefinition,
  PermissionKey,
  RoleDefinition,
} from '@vyonex/shared-types';
import { isUserAssignableRole } from '@vyonex/shared-utils';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { UserModel } from '../users/user.model';
import { UserProfileDTO, toUserProfileDTO } from '../users/user.types';
import { PermissionDocument, PermissionModel } from './permission.model';
import { RoleDocument, RoleModel } from './role.model';
import { DEFAULT_PERMISSION_SEEDS, DEFAULT_ROLE_SEEDS } from './role.types';

export function toRoleDTO(doc: RoleDocument): RoleDefinition {
  return {
    id: doc._id.toString(),
    key: doc.key,
    name: doc.name,
    description: doc.description,
    permissions: doc.permissions,
    isSystem: doc.isSystem,
    isAdminRole: doc.isAdminRole,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toPermissionDTO(doc: PermissionDocument): PermissionDefinition {
  return {
    id: doc._id.toString(),
    key: doc.key,
    module: doc.module,
    description: doc.description,
  };
}

export const roleService = {
  async ensureDefaultRolesAndPermissions(): Promise<void> {
    for (const perm of DEFAULT_PERMISSION_SEEDS) {
      await PermissionModel.updateOne(
        { key: perm.key },
        { $setOnInsert: perm },
        { upsert: true },
      );
    }

    for (const role of DEFAULT_ROLE_SEEDS) {
      await RoleModel.updateOne(
        { key: role.key },
        {
          $setOnInsert: {
            key: role.key,
            name: role.name,
            description: role.description,
            isSystem: true,
            isAdminRole: role.isAdminRole,
          },
          ...(role.isAdminRole
            ? { $set: { permissions: role.permissions } }
            : { $addToSet: { permissions: { $each: role.permissions } } }),
        },
        { upsert: true },
      );
    }
  },

  async listRoles(includeAdminRole = false): Promise<RoleDefinition[]> {
    const query = includeAdminRole ? {} : { isAdminRole: false };
    const roles = await RoleModel.find(query).sort({ isAdminRole: 1, name: 1 });
    return roles.map(toRoleDTO);
  },

  async listPermissions(): Promise<PermissionDefinition[]> {
    const perms = await PermissionModel.find().sort({ module: 1, key: 1 });
    return perms.map(toPermissionDTO);
  },

  async resolvePermissionsForRoles(roles: AccountRole[]): Promise<PermissionKey[]> {
    if (roles.length === 0) return [];
    const roleDocs = await RoleModel.find({ key: { $in: roles } }).lean();
    const set = new Set<PermissionKey>();
    for (const roleDoc of roleDocs) {
      for (const perm of roleDoc.permissions) {
        set.add(perm);
      }
    }
    return Array.from(set);
  },

  async switchActiveRole(userId: string, activeRole: AccountRole): Promise<UserProfileDTO> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User account not found', 'USER_NOT_FOUND');
    }

    if (!user.roles.includes(activeRole)) {
      throw new ForbiddenError(
        `Role ${activeRole} is not assigned to your account`,
        'ROLE_NOT_ASSIGNED',
      );
    }

    user.activeRole = activeRole;
    await user.save();
    return toUserProfileDTO(user);
  },

  async selfAssignRoles(userId: string, requestedRoles: AccountRole[]): Promise<UserProfileDTO> {
    const uniqueRoles = Array.from(new Set(requestedRoles));

    for (const role of uniqueRoles) {
      if (!isUserAssignableRole(role) || role === ACCOUNT_ROLES.SUPER_ADMIN) {
        throw new ForbiddenError(
          `Role ${role} cannot be self-assigned`,
          'FORBIDDEN_ROLE_ASSIGNMENT',
        );
      }
    }

    if (uniqueRoles.length === 0) {
      throw new BadRequestError('At least one business role is required', 'INVALID_ROLES');
    }

    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User account not found', 'USER_NOT_FOUND');
    }

    const preservesSuperAdmin = user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN);
    const updatedRoles: AccountRole[] = preservesSuperAdmin
      ? Array.from(new Set([...uniqueRoles, ACCOUNT_ROLES.SUPER_ADMIN]))
      : uniqueRoles;

    user.roles = updatedRoles;
    if (!updatedRoles.includes(user.activeRole)) {
      user.activeRole = uniqueRoles[0];
    }

    await user.save();
    return toUserProfileDTO(user);
  },
};
