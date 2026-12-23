export const VYONEX_BRAND = {
  name: 'VYONEX',
  tagline: 'Where Ideas Meet Opportunities.',
  subscriptionPriceInr: 149,
  trialDays: 7,
} as const;

export const BRAND_COLORS = {
  primary: '#14213D', // Deep Navy
  secondary: '#356DF3', // Electric Blue
  accent: '#8055E8', // Vibrant Violet
  highlight: '#35C9D0', // Soft Cyan
  background: '#F7F8FC',
  card: '#FFFFFF',
  text: '#172033',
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
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  primary: BRAND_COLORS.primary,
  primaryHover: '#1D2F57',
  secondary: BRAND_COLORS.secondary,
  secondaryHover: '#265AE0',
  accent: BRAND_COLORS.accent,
  highlight: BRAND_COLORS.highlight,
  background: BRAND_COLORS.background,
  surface: BRAND_COLORS.card,
  surfaceElevated: '#FFFFFF',
  border: '#E2E8F0',
  textPrimary: BRAND_COLORS.text,
  textSecondary: '#475569',
  textMuted: '#64748B',
  textInverse: '#FFFFFF',
  success: '#10B981',
  successSoft: '#ECFDF5',
  warning: '#F59E0B',
  warningSoft: '#FFFBEB',
  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
  info: '#356DF3',
  infoSoft: '#EEF4FF',
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  primary: '#1E2F54',
  primaryHover: '#283D6D',
  secondary: '#4B7DF7',
  secondaryHover: '#356DF3',
  accent: '#946DF0',
  highlight: '#35C9D0',
  background: '#0B1220',
  surface: '#111A2E',
  surfaceElevated: '#17233C',
  border: '#233252',
  textPrimary: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',
  success: '#34D399',
  successSoft: '#064E3B',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  danger: '#F87171',
  dangerSoft: '#450A0A',
  info: '#60A5FA',
  infoSoft: '#172554',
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
  fontFamilySans: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  sizes: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 20,
    xxl: 24,
    display: 30,
  },
  weights: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export const GRADIENTS = {
  brandHero: ['#14213D', '#356DF3'] as const,
  accentAction: ['#356DF3', '#8055E8'] as const,
  highlightPill: ['#356DF3', '#35C9D0'] as const,
} as const;
