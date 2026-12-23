# VYONEX – System Architecture

**Tagline:** *Where Ideas Meet Opportunities.*

## 1. High-Level Topology

VYONEX is structured as a unified **pnpm + Turborepo** monorepo containing **three client applications** connected to **one central Express + TypeScript + MongoDB backend**:

```
┌────────────────────────┐   ┌────────────────────────┐   ┌────────────────────────┐
│  apps/user-mobile      │   │  apps/admin-web        │   │  apps/admin-mobile     │
│  React Native + Expo   │   │  React + Vite + TW     │   │  React Native + Expo   │
└───────────┬────────────┘   └───────────┬────────────┘   └───────────┬────────────┘
            │                            │                            │
            └────────────────────────────┼────────────────────────────┘
                                         ▼
                     ┌──────────────────────────────────────┐
                     │        packages/api-client           │
                     │  Typed HTTP + Token Rotation Client  │
                     └───────────────────┬──────────────────┘
                                         │ HTTPS / REST (/api/v1)
                                         ▼
                     ┌──────────────────────────────────────┐
                     │           apps/backend               │
                     │  Express + TypeScript + Mongoose     │
                     │  Modules: auth, users, roles, admin  │
                     └───────────────────┬──────────────────┘
                                         │
                                         ▼
                     ┌──────────────────────────────────────┐
                     │      MongoDB Atlas / MongoDB 7+      │
                     └──────────────────────────────────────┘
```

## 2. Shared Workspace Packages

| Package | Responsibility |
| --- | --- |
| `@vyonex/shared-types` | Canonical TypeScript interfaces, roles (`AccountRole`), permissions (`PermissionKey`), and API contracts |
| `@vyonex/validation` | Shared Zod schemas consumed by backend request validators and frontend forms |
| `@vyonex/design-tokens` | Brand palette (`#14213D`, `#356DF3`, `#8055E8`, `#35C9D0`), light/dark themes, spacing, typography |
| `@vyonex/shared-utils` | Role helpers, permission evaluators, location/currency/name formatters |
| `@vyonex/api-client` | Central `fetch`-based REST wrapper with timeout control and single-flight JWT refresh rotation |

## 3. Security & RBAC Boundaries

1. **Dual-Scope JWT Authentication**:
   - Standard user login (`POST /api/v1/auth/login`) issues tokens with `scope: "USER"`.
   - Super Admin login (`POST /api/v1/admin/auth/login`) verifies `SUPER_ADMIN` role membership and issues tokens with `scope: "ADMIN"`.
   - All `/api/v1/admin/*` routes enforce `requireSuperAdmin`, requiring BOTH `scope === "ADMIN"` and `SUPER_ADMIN` role membership.
2. **Refresh Token Rotation & Reuse Detection**:
   - Only SHA-256 hashes of refresh tokens are persisted in `refreshTokens`.
   - Each refresh rotates the token within a `tokenFamily`. Presenting an already-rotated token revokes the entire `tokenFamily`.
3. **Role Self-Assignment Guard**:
   - Ordinary users may hold multiple business roles (`COMPANY_OWNER`, `PROJECT_OWNER`, `FREELANCER`, `INFLUENCER`, `SPONSOR`) and switch `activeRole` at runtime.
   - `SUPER_ADMIN` is blocked from registration and `/roles/self-assign` at both Zod validation and service layers.
4. **Admin Audit Logging**:
   - Administrative logins, user moderation actions, and role permission updates are recorded in `adminAuditLogs`.
