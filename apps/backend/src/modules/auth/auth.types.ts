import { AccountRole, TokenScope } from '@vyonex/shared-types';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  roles: AccountRole[];
  scope: TokenScope;
  sid?: string;
  iat?: number;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  family: string;
  scope: TokenScope;
  jti: string;
  type: 'refresh';
}

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}
