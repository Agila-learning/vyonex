# VYONEX – AWS Production Deployment Guide

**Architecture:** Cost-conscious EC2 (`t3.small`/`t3.medium`) running PM2 (`vyonex-api` + `vyonex-worker`), Nginx TLS reverse proxy, Amazon S3 private media bucket + optional CloudFront signed CDN, MongoDB Atlas, and CloudWatch logs/alarms.

---

## 1. Prerequisites & Runtime Versions
- **OS**: Ubuntu 24.04 LTS (`x86_64` or `arm64`)
- **Node.js**: `>= 20.0.0` (LTS 20.x or 22.x recommended; if using Node 24 against MongoDB Atlas `mongodb+srv://`, `apps/backend/src/config/database.ts` automatically pins `TLSv1.2`)
- **pnpm**: `9.15.4` via `corepack enable && corepack prepare pnpm@9.15.4 --activate`
- **PM2**: `npm install -g pm2`
- **Nginx & Certbot**: `sudo apt install -y nginx certbot python3-certbot-nginx`
- **FFmpeg**: Bundled via `ffmpeg-static` in `@vyonex/backend`, or set `FFMPEG_PATH=/usr/bin/ffmpeg` for system builds.

---

## 2. S3 & IAM Least-Privilege Setup
1. Create private S3 bucket (`vyonex-prod-media-private` in `ap-south-1`).
2. **Block All Public Access**: Enabled (4/4 checkboxes on S3 bucket).
3. Configure bucket lifecycle rules:
   - Abort incomplete multipart uploads after `1 day`.
   - Transition archived/deleted object versions or temporary prefixes after `30 days`.
4. Configure CORS on S3 **only for explicit verified web/admin origins** if browser presigned PUT uploads are used, allowing `PUT`, `GET`, `HEAD` and `ETag` response header.
5. Attach an EC2 IAM Instance Profile with least-privilege permissions scoped strictly to `arn:aws:s3:::vyonex-prod-media-private/*`:
   - `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:AbortMultipartUpload`, `s3:ListBucket` (bucket ARN).
   - Never embed permanent IAM user access keys in mobile/web builds or commit `.env` to Git.
6. Optional **CloudFront Origin Access Control (OAC)**:
   - Configure CloudFront trusted key group (`CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`) + `CDN_BASE_URL=https://media.vyonex.com`.
   - `S3StorageAdapter.getReadUrl()` automatically issues RSA-SHA1 CloudFront signed URLs when CloudFront keys are set, or falls back cleanly to short-lived S3 presigned GET URLs (`3600s`).

---

## 3. EC2 Directory Layout & Environment Setup
```bash
sudo mkdir -p /var/www/vyonex/releases /var/www/vyonex/shared
sudo chown -R $USER:$USER /var/www/vyonex
```
Place production environment variables at `/var/www/vyonex/shared/backend.env` using [apps/backend/.env.production.example](file:///c:/VYONEX/apps/backend/.env.production.example):
- `NODE_ENV=production`
- `ENABLE_IN_PROCESS_WORKERS=false` (so `vyonex-api` stays lean and `vyonex-worker` handles async queues)
- `STORAGE_PROVIDER=s3`
- Unique 64-char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`
- `ADMIN_MFA_REQUIRED=true`

---

## 4. Nginx Reverse Proxy & HTTPS (Certbot)
1. Copy `deploy/nginx/vyonex-api.conf` to `/etc/nginx/sites-available/vyonex-api.conf` and symlink to `/etc/nginx/sites-enabled/`.
2. Replace `api.vyonex.com` with your production domain.
3. Obtain TLS certificate:
   ```bash
   sudo certbot --nginx -d api.vyonex.com
   sudo systemctl enable certbot.timer
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. `vyonex-api.conf` configures:
   - `client_max_body_size 210M` for video uploads,
   - HTTP Range header forwarding + `proxy_buffering off` for streaming,
   - `/socket.io/` HTTP/1.1 WebSocket upgrade headers with 24h idle timeouts.

---

## 5. Deployment, PM2 Management & Rollback
```bash
# Deploy current commit cleanly (builds, verifies indexes, reloads PM2, checks /api/v1/readyz)
bash deploy/scripts/deploy.sh production

# Verify PM2 processes & logs
pm2 status
pm2 logs vyonex-api --lines 50
pm2 logs vyonex-worker --lines 50

# Enable startup hook across EC2 reboots
pm2 startup systemd

# Non-destructive instant rollback to previous release
bash deploy/scripts/rollback.sh production
```
> Note: Production EC2 deployment has NOT yet been provisioned or executed because AWS account credentials/EC2 host were not supplied in this workspace. All scripts and configs are verified locally and ready for live provisioning.
