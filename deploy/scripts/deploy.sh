#!/usr/bin/env bash
set -euo pipefail

# Non-destructive atomic release deployment script for VYONEX EC2
APP_ROOT="/var/www/vyonex"
RELEASES_DIR="${APP_ROOT}/releases"
SHARED_ENV="${APP_ROOT}/shared/backend.env"
ENV_NAME="${1:-production}"
TIMESTAMP="$(date -u +%Y%m%d%H%M%S)"
RELEASE_DIR="${RELEASES_DIR}/${TIMESTAMP}"

if [[ ! -f "${SHARED_ENV}" ]]; then
  echo "ERROR: Missing shared env file at ${SHARED_ENV}" >&2
  exit 1
fi

echo "==> Creating release directory ${RELEASE_DIR}"
mkdir -p "${RELEASE_DIR}"
git archive HEAD | tar -x -C "${RELEASE_DIR}"

ln -sfn "${SHARED_ENV}" "${RELEASE_DIR}/apps/backend/.env"

cd "${RELEASE_DIR}"
echo "==> Installing workspace dependencies"
pnpm install --frozen-lockfile

echo "==> Building packages and backend"
pnpm run build:packages
pnpm --filter @vyonex/backend build
pnpm --filter @vyonex/admin-web build

echo "==> Synchronizing MongoDB indexes (non-destructive)"
NODE_ENV="${ENV_NAME}" pnpm --filter @vyonex/backend verify:indexes

echo "==> Updating current symlink"
ln -sfn "${RELEASE_DIR}" "${APP_ROOT}/current"

echo "==> Reloading PM2 API & Worker processes"
cd "${APP_ROOT}/current"
pm2 startOrReload deploy/ecosystem.config.cjs --env "${ENV_NAME}"
pm2 save

echo "==> Waiting for API readiness (/api/v1/readyz)"
for i in {1..15}; do
  if curl -fsS "http://127.0.0.1:5000/api/v1/readyz" | grep -q '"ready":true'; then
    echo "SUCCESS: VYONEX deployment ${TIMESTAMP} verified healthy."
    exit 0
  fi
  sleep 2
done

echo "ERROR: Readiness check failed! Initiating automatic rollback." >&2
bash "${APP_ROOT}/current/deploy/scripts/rollback.sh" "${ENV_NAME}"
exit 1
