import {
  ACCOUNT_ROLES,
  AccountRole,
  PERMISSIONS,
  PermissionDefinition,
  PermissionKey,
  ROLE_METADATA,
  RoleDefinition,
} from '@vyonex/shared-types';

export interface RoleSeedSpec {
  key: AccountRole;
  name: string;
  description: string;
  permissions: PermissionKey[];
  isAdminRole: boolean;
}

export const DEFAULT_PERMISSION_SEEDS: Array<{
  key: PermissionKey;
  module: string;
  description: string;
}> = [
  { key: PERMISSIONS.USER_READ_SELF, module: 'users', description: 'Read own user profile' },
  { key: PERMISSIONS.USER_UPDATE_SELF, module: 'users', description: 'Update own user profile' },
  { key: PERMISSIONS.ROLE_SWITCH_SELF, module: 'roles', description: 'Switch active business role' },
  { key: PERMISSIONS.ROLE_SELF_ASSIGN, module: 'roles', description: 'Manage own non-admin business roles' },
  { key: PERMISSIONS.VIDEO_CREATE, module: 'videos', description: 'Upload business videos' },
  { key: PERMISSIONS.VIDEO_MODERATE, module: 'videos', description: 'Approve or reject videos' },
  { key: PERMISSIONS.PROJECT_CREATE, module: 'projects', description: 'Create marketplace projects' },
  { key: PERMISSIONS.PROJECT_APPLY, module: 'projects', description: 'Apply and submit proposals to projects' },
  { key: PERMISSIONS.PROJECT_MANAGE, module: 'projects', description: 'Manage project milestones and deliverables' },
  { key: PERMISSIONS.CAMPAIGN_CREATE, module: 'sponsorships', description: 'Create sponsorship campaigns' },
  { key: PERMISSIONS.CAMPAIGN_APPLY, module: 'sponsorships', description: 'Apply to sponsorship campaigns' },
  { key: PERMISSIONS.CAMPAIGN_MANAGE, module: 'sponsorships', description: 'Manage sponsorship negotiations, deliverables, and payment records' },
  { key: PERMISSIONS.CAMPAIGN_MODERATE, module: 'sponsorships', description: 'Moderate sponsorship campaigns' },
  { key: PERMISSIONS.AFFILIATE_MANAGE, module: 'sponsorships', description: 'Manage affiliate programs, referral links, and commissions' },
  { key: PERMISSIONS.ADMIN_DASHBOARD_VIEW, module: 'admin', description: 'View Super Admin dashboard summary' },
  { key: PERMISSIONS.ADMIN_USER_READ, module: 'admin', description: 'View and search platform users' },
  { key: PERMISSIONS.ADMIN_USER_UPDATE, module: 'admin', description: 'Edit user profile and roles' },
  { key: PERMISSIONS.ADMIN_USER_SUSPEND, module: 'admin', description: 'Suspend or block user accounts' },
  { key: PERMISSIONS.ADMIN_USER_VERIFY, module: 'admin', description: 'Verify business and creator accounts' },
  { key: PERMISSIONS.ADMIN_ROLE_MANAGE, module: 'admin', description: 'Manage role permissions' },
  { key: PERMISSIONS.ADMIN_AUDIT_VIEW, module: 'admin', description: 'View administrative audit logs' },
  { key: PERMISSIONS.ADMIN_SETTINGS_MANAGE, module: 'admin', description: 'Manage platform configuration' },
];

const BASE_USER_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.USER_READ_SELF,
  PERMISSIONS.USER_UPDATE_SELF,
  PERMISSIONS.ROLE_SWITCH_SELF,
  PERMISSIONS.ROLE_SELF_ASSIGN,
  PERMISSIONS.VIDEO_CREATE,
  PERMISSIONS.PROJECT_APPLY,
];

export const DEFAULT_ROLE_SEEDS: RoleSeedSpec[] = [
  {
    key: ACCOUNT_ROLES.COMPANY_OWNER,
    name: ROLE_METADATA.COMPANY_OWNER.label,
    description: ROLE_METADATA.COMPANY_OWNER.description,
    permissions: [...BASE_USER_PERMISSIONS, PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_MANAGE],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.PROJECT_OWNER,
    name: ROLE_METADATA.PROJECT_OWNER.label,
    description: ROLE_METADATA.PROJECT_OWNER.description,
    permissions: [...BASE_USER_PERMISSIONS, PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_MANAGE],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.FREELANCER,
    name: ROLE_METADATA.FREELANCER.label,
    description: ROLE_METADATA.FREELANCER.description,
    permissions: [...BASE_USER_PERMISSIONS],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.INFLUENCER,
    name: ROLE_METADATA.INFLUENCER.label,
    description: ROLE_METADATA.INFLUENCER.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.CAMPAIGN_APPLY,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.SPONSOR,
    name: ROLE_METADATA.SPONSOR.label,
    description: ROLE_METADATA.SPONSOR.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.PROJECT_CREATE,
      PERMISSIONS.PROJECT_MANAGE,
      PERMISSIONS.CAMPAIGN_CREATE,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.CONTENT_CREATOR,
    name: ROLE_METADATA.CONTENT_CREATOR.label,
    description: ROLE_METADATA.CONTENT_CREATOR.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.CAMPAIGN_APPLY,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.BRAND_ADVERTISER,
    name: ROLE_METADATA.BRAND_ADVERTISER.label,
    description: ROLE_METADATA.BRAND_ADVERTISER.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.PROJECT_CREATE,
      PERMISSIONS.PROJECT_MANAGE,
      PERMISSIONS.CAMPAIGN_CREATE,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.SPONSORSHIP_MANAGER,
    name: ROLE_METADATA.SPONSORSHIP_MANAGER.label,
    description: ROLE_METADATA.SPONSORSHIP_MANAGER.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.CAMPAIGN_CREATE,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.MARKETING_PARTNER,
    name: ROLE_METADATA.MARKETING_PARTNER.label,
    description: ROLE_METADATA.MARKETING_PARTNER.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.CAMPAIGN_APPLY,
      PERMISSIONS.CAMPAIGN_CREATE,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.CAMPAIGN_MANAGER,
    name: ROLE_METADATA.CAMPAIGN_MANAGER.label,
    description: ROLE_METADATA.CAMPAIGN_MANAGER.description,
    permissions: [
      ...BASE_USER_PERMISSIONS,
      PERMISSIONS.CAMPAIGN_CREATE,
      PERMISSIONS.CAMPAIGN_MANAGE,
      PERMISSIONS.AFFILIATE_MANAGE,
    ],
    isAdminRole: false,
  },
  {
    key: ACCOUNT_ROLES.SUPER_ADMIN,
    name: ROLE_METADATA.SUPER_ADMIN.label,
    description: ROLE_METADATA.SUPER_ADMIN.description,
    permissions: Object.values(PERMISSIONS),
    isAdminRole: true,
  },
];

export type RoleDTO = RoleDefinition;
export type PermissionDTO = PermissionDefinition;
