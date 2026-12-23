export const colors = {
  background: '#000000',
  surface: '#16161A',
  border: '#2A2A30',
  text: '#FFFFFF',
  textMuted: '#A1A1AA',
  accent: '#FFD60A',
  danger: '#FF453A',
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

/** Minimum touch target recommended by Android and iOS accessibility guides. */
export const MIN_TOUCH = 48;
