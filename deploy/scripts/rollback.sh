#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="/var/www/vyonex"
RELEASES_DIR="${APP_ROOT}/releases"
ENV_NAME="${1:-production}"

CURRENT_TARGET="$(readlink -f "${APP_ROOT}/current" || true)"
PREVIOUS_RELEASE="$(ls -1dt "${RELEASES_DIR}"/* | grep -v "${CURRENT_TARGET}" | head -n 1 || true)"

if [[ -z "${PREVIOUS_RELEASE}" || ! -d "${PREVIOUS_RELEASE}" ]]; then
  echo "ERROR: No previous release directory available to roll back." >&2
  exit 1
fi

echo "==> Rolling back current symlink to ${PREVIOUS_RELEASE}"
ln -sfn "${PREVIOUS_RELEASE}" "${APP_ROOT}/current"

cd "${APP_ROOT}/current"
pm2 startOrReload deploy/ecosystem.config.cjs --env "${ENV_NAME}"
pm2 save

curl -fsS "http://127.0.0.1:5000/api/v1/readyz" | grep -q '"ready":true'
echo "SUCCESS: Rollback to ${PREVIOUS_RELEASE} verified healthy."
