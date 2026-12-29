export const VYONEX_BRAND = {
  name: 'FIC VYONEX',
  shortName: 'FIC VYONEX',
  tagline: 'Where Ideas Meet Opportunities.',
  subscriptionPriceInr: 149,
  trialDays: 7,
} as const;

export const BRAND_COLORS = {
  primary: '#14213D', // Primary Navy
  secondary: '#356DF3', // Primary Electric Blue
  accent: '#8055E8', // Secondary Violet
  highlight: '#35C9D0', // Accent Cyan
  background: '#F5F7FC', // Light Canvas
  surface: '#FFFFFF',
  card: '#FFFFFF',
  text: '#172033', // Primary Text
  textSecondary: '#64748B',
  border: '#E5EAF3',
  success: '#16A34A',
  warning: '#F59E0B',
  error: '#DC2626',
} as const;

export interface ThemePalette {
  mode: 'light' | 'dark';
  primary: string;
  primaryHover: string;
  secondary: string;
  secondaryHover: string;
  accent: string;
  highlight: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  border: string;
  divider: string;
  focusRing: string;
  overlay: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerHover: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  navySoft: string;
  violetSoft: string;
  cyanSoft: string;
  shimmerBase: string;
  shimmerHighlight: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  primary: BRAND_COLORS.primary,
  primaryHover: '#1B2D52',
  secondary: BRAND_COLORS.secondary,
  secondaryHover: '#2458DB',
  accent: BRAND_COLORS.accent,
  highlight: BRAND_COLORS.highlight,
  background: BRAND_COLORS.background,
  surface: BRAND_COLORS.surface,
  surfaceElevated: '#FFFFFF',
  surfaceSubtle: '#EEF2FA',
  border: BRAND_COLORS.border,
  divider: '#EDF1F8',
  focusRing: 'rgba(53, 109, 243, 0.25)',
  overlay: 'rgba(20, 33, 61, 0.52)',
  textPrimary: BRAND_COLORS.text,
  textSecondary: BRAND_COLORS.textSecondary,
  textMuted: '#64748B',
  textInverse: '#FFFFFF',
  success: BRAND_COLORS.success,
  successSoft: '#ECFDF3',
  warning: BRAND_COLORS.warning,
  warningSoft: '#FFFBEB',
  danger: BRAND_COLORS.error,
  dangerHover: '#B91C1C',
  dangerSoft: '#FEF2F2',
  info: BRAND_COLORS.secondary,
  infoSoft: '#EEF4FF',
  navySoft: '#EBF0F9',
  violetSoft: '#F3EEFF',
  cyanSoft: '#ECFEFF',
  shimmerBase: '#E5EAF3',
  shimmerHighlight: '#F4F7FC',
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  primary: '#1E2F54',
  primaryHover: '#293F70',
  secondary: '#4B7DF7',
  secondaryHover: '#356DF3',
  accent: '#946DF0',
  highlight: '#35C9D0',
  background: '#0B1220',
  surface: '#111A2E',
  surfaceElevated: '#17233C',
  surfaceSubtle: '#162038',
  border: '#233252',
  divider: '#1D2944',
  focusRing: 'rgba(75, 125, 247, 0.35)',
  overlay: 'rgba(6, 10, 20, 0.72)',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',
  success: '#22C55E',
  successSoft: '#052E16',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  danger: '#EF4444',
  dangerHover: '#DC2626',
  dangerSoft: '#450A0A',
  info: '#60A5FA',
  infoSoft: '#172554',
  navySoft: '#1A2742',
  violetSoft: '#2B1F4E',
  cyanSoft: '#0B3540',
  shimmerBase: '#1B2742',
  shimmerHighlight: '#243456',
};

export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 9999,
} as const;

export const TYPOGRAPHY = {
  // Clean Instagram & LinkedIn inspired editorial + UI typography stack with Indic script support
  fontFamilySans:
    '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Naskh Arabic", sans-serif',
  fontFamilyHeading:
    '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Tamil", "Noto Sans Devanagari", sans-serif',
  fontFamilyDisplay:
    '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", Roboto, "Noto Sans Tamil", sans-serif',
  fontFamilyBody:
    '-apple-system, BlinkMacSystemFont, Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Naskh Arabic", sans-serif',
  fontFamilyIndic:
    '"Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Naskh Arabic", sans-serif',
  sizes: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 20,
    xxl: 24,
    display: 30,
  },
  lineHeights: {
    xs: 16,
    sm: 20,
    md: 24,
    lg: 26,
    xl: 28,
    xxl: 32,
    display: 38,
  },
  letterSpacing: {
    tight: -0.4,
    snug: -0.2,
    normal: 0,
    wide: 0.25,
    caps: 0.8,
  },
  weights: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    extrabold: '800',
  },
  scale: {
    display: { fontSize: 28, lineHeight: 35, fontWeight: '700' as const, letterSpacing: -0.35 },
    h1: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.25 },
    h2: { fontSize: 19, lineHeight: 26, fontWeight: '600' as const, letterSpacing: -0.2 },
    h3: { fontSize: 17, lineHeight: 23, fontWeight: '600' as const, letterSpacing: -0.1 },
    body: { fontSize: 14, lineHeight: 21, fontWeight: '400' as const, letterSpacing: 0 },
    label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const, letterSpacing: 0.05 },
    caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const, letterSpacing: 0.1 },
  },
} as const;

export const SHADOWS = {
  sm: {
    shadowColor: '#14213D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  md: {
    shadowColor: '#14213D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  lg: {
    shadowColor: '#14213D',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 8,
  },
} as const;

export const MOTION = {
  fastMs: 140,
  normalMs: 220,
  slowMs: 360,
  shimmerMs: 1100,
  pressScale: 0.975,
} as const;

export const GRADIENTS = {
  brandHero: ['#14213D', '#356DF3'] as const,
  accentAction: ['#356DF3', '#8055E8'] as const,
  highlightPill: ['#356DF3', '#35C9D0'] as const,
  navyDeep: ['#0B1220', '#14213D'] as const,
  successBanner: ['#16A34A', '#0D9488'] as const,
} as const;
