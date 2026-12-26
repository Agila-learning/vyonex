# VYONEX – Design System Specification (`docs/ui-ux/DESIGN_SYSTEM.md`)

**Brand:** VYONEX — *Where Ideas Meet Opportunities*  
**Package Source:** [packages/design-tokens/src/index.ts](file:///c:/VYONEX/packages/design-tokens/src/index.ts)

---

## 1. Colour System

| Token | Hex Value | Usage |
|---|---|---|
| Primary Navy (`primary`) | `#14213D` | Executive headers, sidebar chrome, high-authority surfaces, primary outlines |
| Primary Blue (`secondary`) | `#356DF3` | Primary CTA buttons, active focus rings, active tab indicators, links |
| Secondary Violet (`accent`) | `#8055E8` | Premium/AI translation highlights, creator badges, hero gradient stop |
| Accent Cyan (`highlight`) | `#35C9D0` | Subtle accent pills, verified telemetry highlights, dark-bg subheadings |
| Background (`background`) | `#F5F7FC` | App & dashboard canvas (Light Mode); `#0B1220` (Dark Mode) |
| Surface (`surface`) | `#FFFFFF` | Cards, panels, modals, bottom sheets (Light Mode); `#111A2E` (Dark Mode) |
| Primary Text (`textPrimary`) | `#172033` | Headings, primary metrics, body copy (Light Mode); `#F1F5F9` (Dark Mode) |
| Secondary Text (`textSecondary`) | `#64748B` | Supporting copy, form labels, metadata, captions (Light Mode); `#94A3B8` (Dark Mode) |
| Border (`border`) | `#E5EAF3` | Card edges, input strokes, table dividers (Light Mode); `#233252` (Dark Mode) |
| Success (`success`) | `#16A34A` | Approved, verified, paid, active entitlements |
| Warning (`warning`) | `#F59E0B` | Pending review, trial expiring soon, revision requested |
| Error (`danger`) | `#DC2626` | Rejected, blocked, validation error, destructive confirmations |

### Gradients
- `brandHero`: `['#14213D', '#356DF3']` — Welcome hero, Admin login backdrop, Premium headers
- `accentAction`: `['#356DF3', '#8055E8']` — Brand emblem, verified AI translation / creator highlights
- `highlightPill`: `['#356DF3', '#35C9D0']` — Active indicators & progress bars

---

## 2. Typography Scale (Instagram & LinkedIn Executive System)

- **UI / Body / Forms:** `-apple-system, BlinkMacSystemFont, Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` (System SF Pro / Roboto / Segoe UI native clarity paired with crisp `Inter` on web)
- **Headings / Display:** `-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", Roboto, sans-serif`
- **Multilingual Fallback Stack:** `'Noto Sans Tamil', 'Noto Sans Devanagari', 'Noto Naskh Arabic', sans-serif` (supports EN, TA, HI, TE, KN, ML, MR, UR RTL, BN, GU, PA)

| Scale | Size (px) | Line Height (px) | Weight | Letter Spacing |
|---|---:|---:|---|---:|
| `display` | 30 | 38 | `700` | `-0.5` |
| `h1` | 24 | 32 | `700` | `-0.35` |
| `h2` | 20 | 28 | `700` | `-0.25` |
| `h3` | 18 | 24 | `600` | `-0.15` |
| `body` | 15 | 22 | `400` | `0` |
| `label` | 13 | 18 | `600` | `0.1` |
| `caption` | 12 | 16 | `500` | `0.2` |
| `micro` | 11 | 14 | `600` | `0.3` |

---

## 3. Spacing, Radii, Elevation & Motion

- **Spacing Scale:** `xxs: 4`, `xs: 8`, `sm: 12`, `md: 16`, `lg: 20`, `xl: 24`, `xxl: 32`, `xxxl: 48`.
- **Corner Radii:** `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `pill: 9999`.
- **Touch Targets:** Minimum `44×44` interactive hit area (`minHeight: 44`).
- **Motion Policy:** Short `150ms` micro-press feedback & `220ms` panel transitions; all JS/CSS animations disable motion when `prefers-reduced-motion: reduce` / `AccessibilityInfo.isReduceMotionEnabled()` is enabled.

---

## 4. Visual Composition Primitives (Major Redesign)

### User Mobile (`apps/user-mobile/src/components/ui/VVisuals.tsx`, `VStates.tsx`)
- **`VAvatar`:** Squircle avatar with sizes `sm | md | lg | xl`, optional Instagram-style gradient `storyRing`, live green `online` dot, blue `verified` badge, and deterministic initials gradient fallback.
- **`VHeroBanner`:** Gradient banner with decorative translucent orbs supporting `brand | navy | violet | cyan` plus metallic loyalty tier palettes (`BRONZE | SILVER | GOLD | PLATINUM | DIAMOND`).
- **`VTintedBand`:** Soft tinted highlight container with left accent border (`blue | violet | cyan | emerald | amber | navy`) for executive briefings, spotlights, and organization/benefits bands.
- **`VSegmentedControl`:** Accessible rounded pill switcher (`accessibilityRole="tab"`) replacing raw row buttons on inbox, project workspace, marketplace, and profile views.
- **`VProgressBar` & `VTimeline`:** Gradient progress indicator (`VProgressBar`) and connected step milestone timeline (`VTimeline`) with done/active/pending states.
- **`VEmptyState` & `VCardSkeleton`:** Multi-layered orbital halo vector empty illustration (`VEmptyState`) and shimmering skeleton cards (`VCardSkeleton` / `VFeedSkeleton`).

### Super Admin Web (`apps/admin-web/src/components/ui/Charts.tsx`)
- **`MetricHeroTile`:** Elevated executive KPI card with top gradient accent stripe, icon badge pill, primary value, and sublabel.
- **`BarComparisonChart`:** Proportional comparison bars (`#356DF3 -> #8055E8`) backed by real MongoDB category/role distributions.
- **`PipelineDonut`:** Responsive SVG ring chart with center metric summary and legend breakdown for live moderation funnels.
