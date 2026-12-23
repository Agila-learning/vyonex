# VYONEX – Mobile Application Release Guide (`User Mobile` & `Admin Mobile`)

## 1. Release Configurations Prepared

| App | Bundle / Package ID | Expo Slug | Key Release Files |
| --- | --- | --- | --- |
| **VYONEX User Mobile (`@vyonex/user-mobile`)** | `com.vyonex.user` (iOS & Android) | `vyonex-user` | [app.json](file:///c:/VYONEX/apps/user-mobile/app.json), [eas.json](file:///c:/VYONEX/apps/user-mobile/eas.json), [.env.production.example](file:///c:/VYONEX/apps/user-mobile/.env.production.example) |
| **VYONEX Super Admin Mobile (`@vyonex/admin-mobile`)** | `com.vyonex.admin` (iOS & Android) | `vyonex-admin` | [app.json](file:///c:/VYONEX/apps/admin-mobile/app.json), [eas.json](file:///c:/VYONEX/apps/admin-mobile/eas.json), [.env.production.example](file:///c:/VYONEX/apps/admin-mobile/.env.production.example) |

---

## 2. EAS Build Profiles (`eas.json`)
Both apps configure:
- **`development`**: Internal dev client for live Expo debugging.
- **`preview`**: Internal Android `.apk` build targeting staging API (`https://staging-api.vyonex.com/api/v1`).
- **`production`**: Store-ready Android `.aab` (`app-bundle`, `autoIncrement: true`) and iOS archive targeting `https://api.vyonex.com/api/v1`.

---

## 3. Permissions, Privacy Manifests & Store Declarations
- **User Mobile Scoped Permissions**:
  - Android: `INTERNET`, `CAMERA`, `RECORD_AUDIO`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`.
  - iOS InfoPlist: Explicit usage descriptions (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSPhotoLibraryUsageDescription`) and `ITSAppUsesNonExemptEncryption: false`.
- **Admin Mobile Least Privilege**: Only requires `INTERNET` permission + `expo-secure-store` token storage.
- **Google Play Data Safety / Apple App Privacy Checklist**:
  - Collected Data: Name, email, phone (optional), business bio/skills, user-generated videos/comments/messages, purchase/subscription status (Razorpay / store billing), moderation reports.
  - Account Deletion Requirement: Supported in-app and via `POST /api/v1/users/me/delete-account` (plus companion web deletion page prior to Play Store review).

---

## 4. Build Commands (Do Not Publish Without Approval)
```bash
# Offline Metro verification verified locally cleanly (Hermes Android JS bundles):
pnpm --filter @vyonex/user-mobile exec npx expo export --platform android
pnpm --filter @vyonex/admin-mobile exec npx expo export --platform android

# EAS Internal Android Testing Build (requires Expo account authentication)
cd apps/user-mobile && eas build --profile preview --platform android
cd apps/admin-mobile && eas build --profile preview --platform android

# Production Store Builds (only after explicit release approval)
cd apps/user-mobile && eas build --profile production --platform all
cd apps/admin-mobile && eas build --profile production --platform all
```

### Pending Store Assets / Accounts
- Final branded PNG app icons (`icon.png`, `adaptive-icon.png`) and `splash.png` design assets.
- Apple Developer Program account (`$99/yr`) & Google Play Console organization account (`$25`).
- Expo EAS project ID linking (`eas init`) and Android Keystore / iOS Distribution Certificates.
- FCM / APNs push notification credentials once remote push dispatch is enabled.
