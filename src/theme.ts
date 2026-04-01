export const colors = {
  bg: '#0F0E17',
  surface: '#1C1B2E',
  surfaceAlt: '#252438',
  border: '#2D2B45',
  primary: '#6C63FF',
  primaryLight: '#8A84FF',
  text: '#FFFFFE',
  textSecondary: '#A7A9BE',
  success: '#2CB67D',
  warning: '#FF8906',
  error: '#F25F4C',
  white: '#FFFFFF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  full: 9999,
};

export const typography = {
  h1: { fontSize: 28, fontWeight: '700' as const, color: colors.text },
  h2: { fontSize: 22, fontWeight: '700' as const, color: colors.text },
  h3: { fontSize: 18, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 15, fontWeight: '400' as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: colors.textSecondary },
  label: { fontSize: 12, fontWeight: '600' as const, color: colors.textSecondary },
};
