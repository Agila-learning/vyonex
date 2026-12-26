# VYONEX – UI/UX Audit (`docs/ui-ux/UI_UX_AUDIT.md`)

**Audit Date:** 2026-12-23  
**Scope:** `@vyonex/design-tokens`, `@vyonex/user-mobile` (48 files), `@vyonex/admin-web` (26 files), `@vyonex/admin-mobile` (17 files).

---

## 1. Existing Frontend Architecture & Token Audit

### Shared Package (`@vyonex/design-tokens`)
- [packages/design-tokens/src/index.ts](file:///c:/VYONEX/packages/design-tokens/src/index.ts) defines `BRAND_COLORS`, `LIGHT_THEME`, `DARK_THEME`, `SPACING`, `RADII`, `TYPOGRAPHY`, and `GRADIENTS`.
- **Gaps Found:**
  - Palette drifted slightly from the VYONEX target tokens (`#F7F8FC` instead of `#F5F7FC`, border `#E2E8F0` instead of `#E5EAF3`, success `#10B981` instead of `#16A34A`, danger `#EF4444` instead of `#DC2626`, `textSecondary` `#475569` instead of `#64748B`).
  - `TYPOGRAPHY` lacked `Manrope` heading font, `Plus Jakarta Sans` display font, `Inter` body token, Indic/Tamil/Urdu RTL font fallbacks, `lineHeights`, `letterSpacing`, `SHADOWS`, `MOTION` (reduced-motion durations), and semantic hover/focus/divider tokens.
  - Across mobile and web TSX files, **308 inline hardcoded `#XXXXXX` color literals** appear outside `@vyonex/design-tokens`.

### User Mobile (`apps/user-mobile`)
- **Navigation:** Bottom Tab Navigator (`Home`, `Discover`, `Upload`, `Opportunities`, `Profile`) wrapped inside Native Stack (`Welcome`, `Login`, `Register`, `ForgotPassword`, onboarding, project/campaign/messaging/subscription/rewards/settings flows).
- **Reusable Components (`src/components/ui/`):** `VButton`, `VInput`, `VCard`, `VBadge`, `VHeader`, `VLoading`, `VEmptyState`, `VideoFeedCard`, `CommentsModal`, `RewardBadge`.
- **UX & Visual Deficiencies Found:**
  1. **Forms & Feedback:** `14` calls to native/browser `Alert.alert` remain (notably in `sponsorships/*`, `ChatScreen`, `MessagesInboxScreen`, `ConversationInfoScreen`), instead of consistent in-app toast / confirmation modal patterns.
  2. **Loading States:** `Skeleton` shimmer placeholders are used only in `admin-web` (`EmptyState.tsx`, `DashboardPage.tsx`); `user-mobile` and `admin-mobile` rely strictly on basic `ActivityIndicator` spinners without card/feed skeletons or shimmer animations.
  3. **Auth Flows:** `RegisterScreen` renders a single long scrolling form without multi-step progression, password strength gauge, or explicit Terms/Privacy consent checkbox; `LoginScreen` lacks Remember-me persistence.
  4. **Post-Upload UX (`DEF-005`):** `UploadVideoScreen` resets local form state after upload and stays on the Upload tab without navigating back or signaling `HomeScreen` to refresh (`My Videos` / feed context).
  5. **Search & Advanced Filters:** `DiscoverScreen`, `OpportunitiesScreen`, `CampaignMarketplaceScreen`, and `CreatorDiscoveryScreen` embed inline filter pills ad hoc instead of a shared reusable `VFilterBar` + mobile bottom-sheet `VFilterSheet` showing applied-filter counts, Clear All, and Reset.
  6. **Typography & Indic Support:** Default system font is used everywhere on React Native without distinct `Manrope` display weights or explicit Tamil/Devanagari/Urdu RTL text direction handling on multilingual containers.

### Super Admin Web (`apps/admin-web`)
- **Navigation & Layout:** Responsive dark-navy sidebar (`AdminLayout.tsx`) + top bar + 12 routed pages (`/`, `/users`, `/roles`, `/videos`, `/translations`, `/projects`, `/sponsorships`, `/messages`, `/subscriptions`, `/rewards`, `/settings`, `/login`).
- **Reusable Components (`src/components/ui/`):** `Button`, `Card`, `Badge`, `EmptyState`, `Skeleton`, `Input`, `Modal`, `Select`, `Table`.
- **UX & Visual Deficiencies Found:**
  1. **Typography:** `index.html` and `tailwind.config.js` do not load or configure `Manrope` and `Plus Jakarta Sans` alongside `Inter` and Noto script fallbacks.
  2. **Placeholder Copy (`DEF-012`):** `DashboardPage.tsx` still displays *"Upcoming module charts remain explicit placeholders."* despite Phases 2–7 modules being live, and dead `PlaceholderPage.tsx` remains in source.
  3. **Navigation Chrome:** Top bar lacks route breadcrumbs and visual notification summary polish; `UsersPage` / `VideosModerationPage` / `SubscriptionsManagementPage` use custom inline filter inputs rather than a shared FilterBar + active-filter chip strip.
  4. **Visualizations & Tables:** Dashboard summary metrics rely on plain text tiles rather than proportion bars/spark visualizers derived from real MongoDB dashboard metrics, and missing unified Toast notifications on mutations.

### Super Admin Mobile (`apps/admin-mobile`)
- **Navigation:** Bottom Tab Navigator across `Dashboard`, `Approvals`, `Users`, `Projects`, `Sponsors`, `Rewards`, `Subs`, `Trans`, `Messages`, `Settings` (10 tabs).
- **Reusable Components (`src/components/ui.tsx`):** Single minimal file (`AdminCard`, `AdminButton`, `AdminInput`) lacking badges, skeleton loaders, empty states, toast feedback, confirmation dialogs, and password toggles.
- **UX & Visual Deficiencies Found:**
  1. Admin dashboard stat cards and list screens (`AdminUsersScreen`, `AdminProjectsScreen`, etc.) lack search/filter bars, status badge chips, skeleton loaders, and pull-to-refresh feedback consistency.
  2. Unused `AdminApprovalsPlaceholderScreen` remains in `AdminAuxScreens.tsx`.

---

## 2. Safe-Area & Responsive Findings
- `<SafeAreaProvider>` and `react-native-safe-area-context` `<SafeAreaView edges={...}>` were wired across `user-mobile` and `admin-mobile` during the pre-Stage-A live hotfix, with `maxWidth: 480` + `100vh` viewport clamping for Expo Web.
- Further responsive refinements needed for Stage D/E/F/I:
  - Horizontal ScrollView/FlatList tabs and filter chips must prevent overflow on narrow screens (`320px–375px`).
  - Minimum `44x44` touch targets (`hitSlop` / `minHeight: 44`), explicit `accessibilityLabel` & `accessibilityRole`, keyboard-avoiding padding (`KeyboardAvoidingView`) on forms/modals, and `@media (prefers-reduced-motion: reduce)` / `AccessibilityInfo.isReduceMotionEnabled()`.

---

## 3. Recommended Stage Sequence
1. **Stage A:** Align `@vyonex/design-tokens` with exact palette, semantic surface/focus/status tokens, typography scale (`Manrope`, `Inter`, `Plus Jakarta Sans`, Indic fallbacks), radii, shadows, and reduced-motion timings (`DONE` next).
2. **Stage B:** Upgrade shared UI component kits (`apps/user-mobile/src/components/ui`, `apps/admin-web/src/components/ui`, `apps/admin-mobile/src/components/ui.tsx`) adding Toast/Confirm dialogs, Skeleton shimmers, Password inputs, FilterBar/FilterDrawer, and font configuration.
3. **Stage C:** Redesign Welcome, Login, Multi-Step Register (with password strength + role chips + language + referral + consent), and Forgot Password across all 3 apps.
4. **Stage D–F:** Upgrade User Mobile, Admin Web (`Executive Overview`, breadcrumbs, charts, bulk actions where backend allows), and Admin Mobile dashboards & operational screens while fixing `DEF-005` & `DEF-012`.
5. **Stage G–J:** Unify Advanced Filtering across discovery/moderation/subscription views, tune micro-interactions & reduced motion, audit accessibility & multi-language/Tamil rendering, and run full regression checks.
