# VYONEX

**Where Ideas Meet Opportunities.**

VYONEX is a production-oriented business social networking ecosystem connecting companies, entrepreneurs, project owners, freelancers, influencers, and sponsors through one shared backend.

## Technology Stack

- **Monorepo**: `pnpm` workspaces (`9.15.4`) + Turborepo (`^2.3.3`) + TypeScript (`^5.7.3`)
- **Backend (`apps/backend`)**: Node.js, Express `4.x`, Mongoose `8.x`, MongoDB Atlas / MongoDB 7+, Zod, JWT, bcryptjs, Helmet, CORS, Express Rate Limit
- **User Mobile (`apps/user-mobile`)**: React Native `0.76.6`, Expo SDK `52`, React Navigation `7`, Expo SecureStore
- **Super Admin Web (`apps/admin-web`)**: React `18.3`, Vite `6`, Tailwind CSS `3.4`, React Router `7`, Lucide Icons
- **Super Admin Mobile (`apps/admin-mobile`)**: React Native `0.76.6`, Expo SDK `52`, React Navigation `7`
- **Shared Packages**:
  - `@vyonex/shared-types`
  - `@vyonex/validation`
  - `@vyonex/design-tokens`
  - `@vyonex/shared-utils`
  - `@vyonex/api-client`

## Folder Structure

```text
vyonex/
├── apps/
│   ├── backend/          # Central Express + TypeScript + Mongoose API (/api/v1)
│   ├── admin-web/        # Super Admin React + Vite + Tailwind web portal
│   ├── user-mobile/      # User React Native + Expo mobile app
│   └── admin-mobile/     # Super Admin React Native + Expo mobile app
├── packages/
│   ├── shared-types/     # Canonical roles, permissions, DTOs, API types
│   ├── validation/       # Shared Zod validation schemas
│   ├── design-tokens/    # Brand palette, typography, light/dark themes
│   ├── shared-utils/     # Role, permission, and formatting helpers
│   └── api-client/       # Central fetch client with refresh-token rotation
├── docs/                 # Architecture, database design, API docs, roadmap
├── .env.example
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

## Installation & Setup

### 1. Install Dependencies & Build Shared Packages

```bash
pnpm install
pnpm build:packages
```

### 2. Configure Environment Variables

Copy `.env.example` into `apps/backend/.env` (and configure `VITE_API_BASE_URL` / `EXPO_PUBLIC_API_BASE_URL` in each app if using a non-default host):

```bash
cp apps/backend/.env.example apps/backend/.env
```

Update `apps/backend/.env` with your MongoDB Atlas `MONGODB_URI` (or local `mongodb://127.0.0.1:27017/vyonex_dev`) and strong random 32+ character `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` values.

To seed an initial Super Admin account without hardcoding credentials in source control, temporarily set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `apps/backend/.env` and run:

```bash
pnpm seed:backend
```

## Running the Applications

Run each app independently or via Turborepo:

```bash
# Backend API (http://localhost:5000/api/v1)
pnpm dev:backend

# Super Admin Web (http://localhost:5173)
pnpm dev:admin-web

# User Mobile (Expo)
pnpm dev:user-mobile

# Super Admin Mobile (Expo on port 8082)
pnpm dev:admin-mobile
```

## Verification & Testing

```bash
# Typecheck all workspaces
pnpm typecheck

# Build backend & admin web + shared packages
pnpm build

# Run backend integration tests (connects to real MongoDB)
pnpm test
```

## Documentation

- [System Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [API Documentation](docs/api-documentation.md)
- [Development Roadmap](docs/development-roadmap.md)

## Troubleshooting

- **Mobile device cannot reach `localhost:5000`**: On physical devices or Android emulators, set `EXPO_PUBLIC_API_BASE_URL` to your LAN IP (e.g. `http://192.168.x.x:5000/api/v1`) or `http://10.0.2.2:5000/api/v1` for Android emulator, and add that origin if needed.
- **Metro fails to resolve `@vyonex/*` packages**: Ensure `pnpm build:packages` has been run so `packages/*/dist` exists, and keep `node-linker=hoisted` in `.npmrc`.
- **Admin login returns `403 ADMIN_ACCESS_REQUIRED`**: Only accounts carrying the `SUPER_ADMIN` role can authenticate via `/api/v1/admin/auth/login`. Seed an admin using `pnpm seed:backend`.
