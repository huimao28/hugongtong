export const PAPER_SPACE = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const

export const PAPER_RADIUS = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 30,
  pill: 999,
} as const

export const PAPER_TYPE = {
  hero: 30,
  display: 28,
  title: 20,
  subtitle: 17,
  card: 16,
  body: 14,
  label: 12,
  caption: 11,
  micro: 10,
} as const

// 清透湖蓝：全站改用系统无衬线字体（旧的思源宋体 PaperSerif 已闲置，不再引用）
export const PAPER_FONT = {
  display: 'sans-serif',
  body: 'sans-serif',
  label: 'sans-serif-medium',
  numeric: 'sans-serif-medium',
  mono: 'monospace',
} as const

export const PAPER_SERIF_FONT = PAPER_FONT.display
export const PAPER_BODY_FONT = PAPER_FONT.body
export const PAPER_LABEL_FONT = PAPER_FONT.label
export const PAPER_NUMERIC_FONT = PAPER_FONT.numeric