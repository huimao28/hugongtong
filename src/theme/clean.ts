import type { ThemeColors, ThemeMode } from '../theme'

/**
 * 「清透湖蓝」视觉体系的尺寸 / 字体 / 投影 / 语义色令牌。
 * 旧的纸本衬线体系（PaperSerif、墨晕、玻璃）已闲置，见 theme.ts 里的 LEGACY_* 与 PaperUI 旧样式。
 */
export const CLEAN_RADIUS = {
  card: 20,
  row: 16,
  tile: 13,
  tileSm: 12,
  tileLg: 15,
  chip: 999,
  button: 14,
  sheet: 24,
} as const

export const CLEAN_FONT = {
  body: 'sans-serif',
  medium: 'sans-serif-medium',
  numeric: 'sans-serif-medium',
} as const

export const CLEAN_SPACE = {
  page: 16,
  card: 16,
  rowV: 11,
} as const

export function isDarkColors(colors: ThemeColors): boolean {
  return /^#0|^#1[0-9a-f]/i.test(colors.background) || colors.background.startsWith('rgba(0')
}

export function cleanShadow(mode: ThemeMode): string {
  return mode === 'dark'
    ? '0px 8px 22px rgba(0,0,0,0.32)'
    : '0px 6px 20px rgba(23,43,77,0.07)'
}

export function cleanFloatShadow(mode: ThemeMode): string {
  return mode === 'dark'
    ? '0px 10px 28px rgba(0,0,0,0.46)'
    : '0px 10px 28px rgba(23,43,77,0.12)'
}

export function cleanShadowByColors(colors: ThemeColors): string {
  return isDarkColors(colors)
    ? '0px 8px 22px rgba(0,0,0,0.32)'
    : '0px 6px 20px rgba(23,43,77,0.07)'
}

export type CleanTone = 'blue' | 'green' | 'amber' | 'violet' | 'teal' | 'neutral' | 'red'

export const CLEAN_TONE_CYCLE: CleanTone[] = ['blue', 'amber', 'violet', 'teal', 'green']

export function cleanTone(tone: CleanTone, colors: ThemeColors): { fg: string; bg: string } {
  switch (tone) {
    case 'blue':
      return { fg: colors.indigo, bg: colors.indigoSoft }
    case 'green':
      return { fg: colors.green, bg: colors.greenSoft }
    case 'amber':
      return { fg: colors.amber, bg: colors.amber + '22' }
    case 'violet':
      return { fg: colors.violet, bg: colors.violetSoft }
    case 'teal':
      return { fg: colors.teal, bg: colors.tealSoft }
    case 'red':
      return { fg: colors.red, bg: colors.redSoft }
    default:
      return { fg: colors.muted, bg: colors.surfaceAlt }
  }
}

export function toneForIndex(index: number): CleanTone {
  const list = CLEAN_TONE_CYCLE
  return list[((index % list.length) + list.length) % list.length]
}
