import { AccountRole, PermissionKey, TokenScope } from '@vyonex/shared-types';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  roles: AccountRole[];
  activeRole: AccountRole;
  permissions: PermissionKey[];
  scope: TokenScope;
  sessionFamily?: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: AuthenticatedContext;
    }
  }
}
