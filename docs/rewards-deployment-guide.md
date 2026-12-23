# VYONEX Phase 6C – Rewards, Loyalty & Benefits Deployment Guide

## 1. Environment & Admin Bootstrap

Set the development or initial production Super Admin seed credentials in `apps/backend/.env` before running database initialization:

```env
SEED_ADMIN_EMAIL=superadmin@vyonex.com
SEED_ADMIN_PASSWORD=<strong-unique-password>
SEED_ADMIN_NAME=VYONEX Super Admin
```

Run idempotent role, permission, plan, translation, and rewards initialization:

```powershell
pnpm --filter @vyonex/backend seed
```

Reward defaults (`DEFAULT_LEVEL_SEEDS`, `DEFAULT_RULE_SEEDS`, `DEFAULT_CATALOG_SEEDS`, `DEFAULT_ACHIEVEMENT_SEEDS`) are also lazily ensured via `ensureDefaultRewardEcosystem()` on server boot and test setup.

## 2. MongoDB Collections & Critical Indexes

Phase 6C adds 19 normalized collections:
- **Configuration**: `rewardLevels` (`key` unique), `rewardPointRules` (`code` unique), `rewardPlatformConfigs` (`singletonKey` unique).
- **Wallets & Immutable Ledger**:
  - `rewardWallets` (`userId` unique, `currentLevel` + `lifetimeEarnedPoints` leaderboard index).
  - `rewardTransactions` (`idempotencyKey` unique, `{ userId, createdAt: -1 }`, `{ status, expiresAt }`). Ledger rows are append-only; reversals record negative counter-entries referencing `reversedTransactionId`.
  - `rewardEventClaims` (`claimKey` unique) — prevents duplicate awards across retries/webhooks.
- **Catalog, Coupons & Experiences**:
  - `rewardCategories`, `rewardCatalog` (`{ status, category, minLevel, pointsRequired }`), `rewardRedemptions` (`{ userId, createdAt: -1 }`, `{ status, reservationExpiresAt }`), `rewardCoupons` (`code` unique), `rewardCouponRedemptions`, `rewardExperienceApplications`.
- **Achievements, Referrals & Fraud**:
  - `rewardAchievements`, `userRewardAchievements` (`{ userId, achievementId }` unique), `referralCampaigns`, `userReferralCodes` (`code` unique, `userId` unique), `referralRegistrations` (`referredUserId` unique), `referralConversions` (`referralRegistrationId` unique), `rewardFraudCases` (`{ status, createdAt: -1 }`).

## 3. Scheduled Expiry Worker & Queue Safety

`apps/backend/src/modules/rewards/workers/rewardWorker.ts` runs `runRewardExpirySweep()` on a 1-hour interval in production/dev (started on backend boot via `startRewardWorkerLoop()`, skipped under `NODE_ENV=test`):
1. Debits expired positive `rewardTransactions` batches (`EXPIRED` ledger entry without reducing `lifetimeEarnedPoints`) and notifies affected users.
2. Expires stale `RESERVED` redemptions past `reservationExpiresAt`, atomically restoring `rewardCatalog.remainingQuantity` and crediting `REFUND` points.
3. Marks expired coupons `isActive: false`.

## 4. Fraud Governance & Compliance Rules

- **Velocity & Abuse Thresholds**: Configured via Super Admin (`suspiciousRiskThreshold`, default `65`). Rapid bursts (`>= 10` events in 60s) or repeated view/save/referral spikes route the award to `PENDING_REVIEW` (`pendingPoints`) and create a `rewardFraudCases` record.
- **No IP-Only Auto-Bans**: Suspicious activity enters admin moderation review (`OPEN -> DISMISSED | POINTS_REVERSED | USER_SUSPENDED`); accounts are never banned purely by shared IP/office NAT.
- **Non-Cash Disclosure**: Reward points represent platform engagement credits, partner coupons, and curated experience eligibility — never redeemable cash or financial securities.
- **Subscription Independence**: Earning and progressing through Bronze–Diamond tiers does NOT require a paid subscription; catalog items may optionally set `requiresActiveSubscription: true`.
