export type ThemeMode = 'light' | 'dark'
export type ThemeModeSetting = 'system' | ThemeMode
export type ThemePaletteId =
  | 'clean'
  | 'cleanNight'
  // 旧「纸本」体系：保留定义但已闲置，不再在界面中展示
  | 'paper'
  | 'paperNight'
  | 'ocean'
  | 'inkjade'
export type LegacyThemePaletteId = 'fresh' | 'warm' | 'ink' | 'neon' | 'mist'
export type ThemeAccentId =
  | 'lake'
  | 'pine'
  | 'plum'
  | 'ember'
  | 'theme'
  | 'teal'
  | 'blue'
  | 'violet'
  | 'pink'
  | 'orange'
  | 'gold'
  | 'cyan'
  | 'slate'
export type GlassLevel = 'clear' | 'balanced' | 'frosted'
export type RadiusLevel = 'soft' | 'round' | 'pill'
export type MotionLevel = 'light' | 'standard' | 'bouncy'

export interface ThemeColors {
  background: string
  canvas: [string, string, string]
  surface: string
  surfaceAlt: string
  text: string
  muted: string
  subtle: string
  line: string
  indigo: string
  indigoSoft: string
  green: string
  greenSoft: string
  amber: string
  red: string
  redSoft: string
  sky: string
  skySoft: string
  violet: string
  violetSoft: string
  teal: string
  tealSoft: string
  onAccent: string
  overlay: string
  shadow: string
  todayTint: string
  hero: [string, string, string]
  accent: string
  accentSoft: string
  glass: string
  glassStrong: string
  glassBorder: string
  glassHighlight: string
  navBg: string
  navBorder: string
  glow1: string
  glow2: string
  heroShadow: string
}

export interface CourseColor {
  bg: string
  text: string
  bar: string
}

export interface ThemePalette {
  id: ThemePaletteId
  name: string
  en: string
  tagline: string
  kind: ThemeMode
  defaultAccent: ThemeAccentId
  swatches: string[]
  preview: {
    bg: string
    surface: string
    hero: [string, string, string]
    accent: string
    text: string
  }
  colors: ThemeColors
}

export interface AccentVariant {
  color: string
  soft: string
  on: string
  grad: [string, string]
}

export interface AccentOption {
  id: Exclude<ThemeAccentId, 'theme'>
  name: string
  swatch: string
  light: AccentVariant
  dark: AccentVariant
}

/**
 * 「清透湖蓝」主色（显示在外观页的少数观感好的主色）。
 */
export const CLEAN_ACCENT_OPTIONS: AccentOption[] = [
  {
    id: 'lake',
    name: '湖蓝',
    swatch: '#1E7BDB',
    light: { color: '#1E7BDB', soft: '#E7F1FD', on: '#FFFFFF', grad: ['#4B9CF0', '#1E7BDB'] },
    dark: { color: '#4FA3F5', soft: 'rgba(79,163,245,0.16)', on: '#08131F', grad: ['#6BB4F7', '#3A8FE6'] },
  },
  {
    id: 'pine',
    name: '松绿',
    swatch: '#178F72',
    light: { color: '#178F72', soft: '#E1F4EC', on: '#FFFFFF', grad: ['#2FB08F', '#178F72'] },
    dark: { color: '#3DBE97', soft: 'rgba(61,190,151,0.16)', on: '#04140E', grad: ['#55D0AB', '#2FA680'] },
  },
  {
    id: 'plum',
    name: '暮紫',
    swatch: '#6355D1',
    light: { color: '#6355D1', soft: '#ECEAFC', on: '#FFFFFF', grad: ['#8577E8', '#6355D1'] },
    dark: { color: '#9C8CF0', soft: 'rgba(156,140,240,0.18)', on: '#0E0A24', grad: ['#B3A5F6', '#7E6FE0'] },
  },
  {
    id: 'ember',
    name: '暖橙',
    swatch: '#C86A2A',
    light: { color: '#C86A2A', soft: '#FCEDDF', on: '#FFFFFF', grad: ['#E58B45', '#C86A2A'] },
    dark: { color: '#E89A55', soft: 'rgba(232,154,85,0.16)', on: '#1A0D03', grad: ['#F2AE6E', '#D4813C'] },
  },
]

/** @deprecated 旧「纸本」强调色，已闲置，不再在界面中展示 */
export const ACCENT_OPTIONS: AccentOption[] = [
  {
    id: 'teal',
    name: '青碧',
    swatch: '#0f8f86',
    light: { color: '#0f8f86', soft: '#dff4f0', on: '#ffffff', grad: ['#13a096', '#0c857e'] },
    dark: { color: '#35c7a8', soft: 'rgba(53,199,168,0.16)', on: '#04140f', grad: ['#35c7a8', '#0f766e'] },
  },
  {
    id: 'blue',
    name: '靛蓝',
    swatch: '#2563eb',
    light: { color: '#2563eb', soft: '#dbeafe', on: '#ffffff', grad: ['#3b82f6', '#2563eb'] },
    dark: { color: '#60a5fa', soft: 'rgba(96,165,250,0.18)', on: '#051426', grad: ['#60a5fa', '#2563eb'] },
  },
  {
    id: 'violet',
    name: '暮紫',
    swatch: '#7c3aed',
    light: { color: '#7c3aed', soft: '#ede9fe', on: '#ffffff', grad: ['#8b5cf6', '#7c3aed'] },
    dark: { color: '#a78bfa', soft: 'rgba(167,139,250,0.18)', on: '#100a24', grad: ['#a78bfa', '#6d28d9'] },
  },
  {
    id: 'pink',
    name: '樱粉',
    swatch: '#c44d86',
    light: { color: '#c44d86', soft: '#fbe4ef', on: '#ffffff', grad: ['#dc7ba0', '#c44d86'] },
    dark: { color: '#f472b6', soft: 'rgba(244,114,182,0.18)', on: '#240915', grad: ['#f472b6', '#be185d'] },
  },
  {
    id: 'orange',
    name: '暖橙',
    swatch: '#b85f2d',
    light: { color: '#b85f2d', soft: '#fde8d4', on: '#fffaf4', grad: ['#e29b3b', '#b85f2d'] },
    dark: { color: '#fb923c', soft: 'rgba(251,146,60,0.18)', on: '#1f0d02', grad: ['#fb923c', '#c2410c'] },
  },
  {
    id: 'gold',
    name: '琥珀',
    swatch: '#ca8a04',
    light: { color: '#b45309', soft: '#fef3c7', on: '#ffffff', grad: ['#d97706', '#b45309'] },
    dark: { color: '#fbbf24', soft: 'rgba(251,191,36,0.18)', on: '#1f1602', grad: ['#fbbf24', '#d97706'] },
  },
  {
    id: 'cyan',
    name: '湖青',
    swatch: '#0e7490',
    light: { color: '#0e7490', soft: '#cffafe', on: '#ffffff', grad: ['#0891b2', '#0e7490'] },
    dark: { color: '#35c7df', soft: 'rgba(53,199,223,0.16)', on: '#051a22', grad: ['#35c7df', '#4b9fe8'] },
  },
  {
    id: 'slate',
    name: '石墨',
    swatch: '#475569',
    light: { color: '#475569', soft: '#e2e8f0', on: '#ffffff', grad: ['#64748b', '#475569'] },
    dark: { color: '#94a3b8', soft: 'rgba(148,163,184,0.18)', on: '#0b1118', grad: ['#94a3b8', '#475569'] },
  },
]

export const GLASS_LEVELS: { id: GlassLevel; name: string }[] = [
  { id: 'clear', name: '通透' },
  { id: 'balanced', name: '均衡' },
  { id: 'frosted', name: '磨砂' },
]

export const RADIUS_LEVELS: { id: RadiusLevel; name: string }[] = [
  { id: 'soft', name: '柔和' },
  { id: 'round', name: '圆润' },
  { id: 'pill', name: '胶囊' },
]

export const MOTION_LEVELS: { id: MotionLevel; name: string }[] = [
  { id: 'light', name: '轻盈' },
  { id: 'standard', name: '标准' },
  { id: 'bouncy', name: 'Q 弹' },
]

export interface GlassTokens {
  level: GlassLevel
  surface: string
  strong: string
  border: string
  highlight: string
  navBg: string
  navBorder: string
}

export interface RadiusTokens {
  level: RadiusLevel
  sm: number
  md: number
  lg: number
  xl: number
  card: number
  sheet: number
  button: number
}

export interface SpringPreset {
  damping: number
  stiffness: number
  mass: number
}

export interface MotionTokens {
  level: MotionLevel
  fluid: boolean
  spring: SpringPreset
  springSoft: SpringPreset
  springSnappy: SpringPreset
  duration: { fast: number; base: number; slow: number }
  close: number
  stagger: number
  pressScale: number
}

const SPRING_PRESETS: Record<
  MotionLevel,
  {
    spring: SpringPreset
    soft: SpringPreset
    snappy: SpringPreset
    durations: { fast: number; base: number; slow: number }
    close: number
    stagger: number
    pressScale: number
  }
> = {
  light: {
    spring: { damping: 22, stiffness: 230, mass: 0.9 },
    soft: { damping: 24, stiffness: 190, mass: 0.95 },
    snappy: { damping: 20, stiffness: 260, mass: 0.9 },
    durations: { fast: 110, base: 190, slow: 280 },
    close: 150,
    stagger: 18,
    pressScale: 0.975,
  },
  standard: {
    spring: { damping: 20, stiffness: 240, mass: 0.9 },
    soft: { damping: 20, stiffness: 220, mass: 0.9 },
    snappy: { damping: 18, stiffness: 260, mass: 0.9 },
    durations: { fast: 140, base: 230, slow: 330 },
    close: 170,
    stagger: 24,
    pressScale: 0.96,
  },
  bouncy: {
    spring: { damping: 17, stiffness: 260, mass: 0.85 },
    soft: { damping: 17, stiffness: 230, mass: 0.85 },
    snappy: { damping: 16, stiffness: 280, mass: 0.85 },
    durations: { fast: 150, base: 250, slow: 350 },
    close: 180,
    stagger: 28,
    pressScale: 0.95,
  },
}

export function getMotionTokens(level: MotionLevel, fluid: boolean): MotionTokens {
  const preset = SPRING_PRESETS[level] ?? SPRING_PRESETS.standard
  return {
    level,
    fluid,
    spring: preset.spring,
    springSoft: preset.soft,
    springSnappy: preset.snappy,
    duration: preset.durations,
    close: preset.close,
    stagger: preset.stagger,
    pressScale: preset.pressScale,
  }
}

const RADIUS_PRESETS: Record<RadiusLevel, Omit<RadiusTokens, 'level'>> = {
  soft: { sm: 8, md: 12, lg: 16, xl: 20, card: 18, sheet: 24, button: 12 },
  round: { sm: 10, md: 14, lg: 18, xl: 22, card: 22, sheet: 30, button: 14 },
  pill: { sm: 12, md: 16, lg: 20, xl: 26, card: 26, sheet: 34, button: 22 },
}

export function getRadiusTokens(level: RadiusLevel): RadiusTokens {
  return { level, ...(RADIUS_PRESETS[level] ?? RADIUS_PRESETS.round) }
}

function parseRgb(value: string): [number, number, number] | null {
  const rgba = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i)
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])]
  const hex = value.match(/^#([0-9a-f]{6})$/i)
  if (!hex) return null
  const num = Number.parseInt(hex[1], 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function withAlpha(value: string, alpha: number): string {
  const rgb = parseRgb(value)
  if (!rgb) return value
  const clamped = Math.max(0, Math.min(1, alpha))
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Number(clamped.toFixed(3))})`
}


export function buildGlassTokens(
  level: GlassLevel,
  kind: ThemeMode,
  colors: ThemeColors,
): GlassTokens {
  const isDark = kind === 'dark'
  const ladder = isDark
    ? { clear: 0.06, balanced: 0.13, frosted: 0.24 }
    : { clear: 0.09, balanced: 0.17, frosted: 0.29 }
  const surfaceAlpha = ladder[level]
  const strongAlpha = Math.min(0.52, surfaceAlpha + 0.10)
  const borderAlpha =
    level === 'clear'
      ? isDark
        ? 0.16
        : 0.56
      : level === 'frosted'
        ? isDark
          ? 0.26
          : 0.76
        : isDark
          ? 0.20
          : 0.66
  const navAlpha = Math.min(0.48, surfaceAlpha + 0.04)
  return {
    level,
    surface: withAlpha(colors.glass, surfaceAlpha),
    strong: withAlpha(colors.glassStrong, strongAlpha),
    border: withAlpha(colors.glassBorder, borderAlpha),
    highlight: withAlpha(
      isDark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.94)',
      isDark ? 0.24 : 0.86,
    ),
    navBg: withAlpha(colors.navBg, navAlpha),
    navBorder: withAlpha(colors.navBorder, borderAlpha),
  }
}

export function applyAccent(
  colors: ThemeColors,
  accentId: ThemeAccentId,
  palette: ThemePalette,
  kind: ThemeMode,
): ThemeColors {
  if (accentId === 'theme') return colors
  const options = palette.id.startsWith('clean') ? CLEAN_ACCENT_OPTIONS : ACCENT_OPTIONS
  const option =
    options.find((item) => item.id === accentId) ??
    options.find((item) => item.id === palette.defaultAccent) ??
    options[0]
  if (!option) return colors
  const variant = kind === 'dark' ? option.dark : option.light
  return {
    ...colors,
    indigo: variant.color,
    indigoSoft: variant.soft,
    sky: variant.color,
    skySoft: variant.soft,
    accent: variant.color,
    accentSoft: variant.soft,
    onAccent: variant.on,
    todayTint: variant.soft,
  }
}

/** 旧「纸本」调色板：保留定义但已闲置，不再在界面中展示 */
export const LEGACY_THEME_PALETTES: ThemePalette[] = [
  {
    id: 'paper',
    name: '湖工纸本',
    en: 'Huguang Paper',
    tagline: '默认 · 暖纸墨色 · 浅色',
    kind: 'light',
    defaultAccent: 'teal',
    swatches: ['#F6F2E9', '#2F5D50', '#B66A35', '#23221E'],
    preview: {
      bg: '#F6F2E9',
      surface: '#FFFCF5',
      hero: ['#264D42', '#2F5D50', '#3A6657'],
      accent: '#2F5D50',
      text: '#23221E',
    },
    colors: {
      background: '#F6F2E9',
      canvas: ['#FAF7F0', '#F6F2E9', '#EEE7D9'],
      surface: 'rgba(255,252,245,0.78)',
      surfaceAlt: 'rgba(239,233,220,0.66)',
      text: '#23221E',
      muted: '#6E675B',
      subtle: '#9B9386',
      line: 'rgba(112,98,80,0.18)',
      indigo: '#2F5D50',
      indigoSoft: '#E3ECE6',
      green: '#2F5D50',
      greenSoft: '#E3ECE6',
      amber: '#B66A35',
      red: '#B54B3C',
      redSoft: '#F5E5E1',
      sky: '#5E8179',
      skySoft: '#E7EFEB',
      violet: '#6B5E8A',
      violetSoft: '#ECE8F2',
      teal: '#3F7F7C',
      tealSoft: '#E3EFEF',
      onAccent: '#F8F4EB',
      overlay: 'rgba(20,30,24,0.36)',
      shadow: '#213A31',
      todayTint: '#E9F0EA',
      hero: ['#264D42', '#2F5D50', '#3A6657'],
      accent: '#2F5D50',
      accentSoft: '#E3ECE6',
      glass: 'rgba(255,252,245,0.58)',
      glassStrong: 'rgba(255,252,245,0.74)',
      glassBorder: 'rgba(255,255,255,0.70)',
      glassHighlight: 'rgba(255,255,255,0.92)',
      navBg: 'rgba(255,252,245,0.62)',
      navBorder: 'rgba(255,255,255,0.76)',
      glow1: 'rgba(47,93,80,0.08)',
      glow2: 'rgba(182,106,53,0.07)',
      heroShadow: 'rgba(32,58,49,0.20)',
    },
  },
  {
    id: 'paperNight',
    name: '夜读纸本',
    en: 'Paper Night',
    tagline: '默认 · 炭纸米白 · 深色',
    kind: 'dark',
    defaultAccent: 'teal',
    swatches: ['#171614', '#23211D', '#8DB8A5', '#F0ECE2'],
    preview: {
      bg: '#171614',
      surface: '#23211D',
      hero: ['#23483E', '#2A5448', '#335E51'],
      accent: '#8DB8A5',
      text: '#F0ECE2',
    },
    colors: {
      background: '#171614',
      canvas: ['#1D1B18', '#171614', '#131210'],
      surface: 'rgba(35,33,29,0.76)',
      surfaceAlt: 'rgba(43,40,34,0.64)',
      text: '#F0ECE2',
      muted: '#B3AB9B',
      subtle: '#80796C',
      line: 'rgba(255,255,255,0.11)',
      indigo: '#8DB8A5',
      indigoSoft: 'rgba(141,184,165,0.16)',
      green: '#8DB8A5',
      greenSoft: 'rgba(141,184,165,0.16)',
      amber: '#D49A5A',
      red: '#DB7A6B',
      redSoft: 'rgba(219,122,107,0.16)',
      sky: '#8AB0A6',
      skySoft: 'rgba(138,176,166,0.16)',
      violet: '#A99BD0',
      violetSoft: 'rgba(169,155,208,0.16)',
      teal: '#86B8B5',
      tealSoft: 'rgba(134,184,181,0.16)',
      onAccent: '#10231C',
      overlay: 'rgba(0,0,0,0.50)',
      shadow: '#000000',
      todayTint: 'rgba(141,184,165,0.12)',
      hero: ['#23483E', '#2A5448', '#335E51'],
      accent: '#8DB8A5',
      accentSoft: 'rgba(141,184,165,0.16)',
      glass: 'rgba(35,33,29,0.52)',
      glassStrong: 'rgba(35,33,29,0.72)',
      glassBorder: 'rgba(255,255,255,0.14)',
      glassHighlight: 'rgba(255,255,255,0.20)',
      navBg: 'rgba(35,33,29,0.66)',
      navBorder: 'rgba(255,255,255,0.16)',
      glow1: 'rgba(141,184,165,0.06)',
      glow2: 'rgba(212,154,90,0.06)',
      heroShadow: 'rgba(0,0,0,0.40)',
    },
  },
  {
    id: 'ocean',
    name: '海盐蓝绿',
    en: 'Ocean Mist',
    tagline: '清冷 · 海盐蓝调 · 浅色',
    kind: 'light',
    defaultAccent: 'teal',
    swatches: ['#F1F5F4', '#2F6F7A', '#4E7F94', '#1F2A2C'],
    preview: {
      bg: '#F1F5F4',
      surface: '#FAFDFC',
      hero: ['#2C6470', '#2F6F7A', '#3A7F86'],
      accent: '#2F6F7A',
      text: '#1F2A2C',
    },
    colors: {
      background: '#F1F5F4',
      canvas: ['#F7FAF9', '#F1F5F4', '#E7EFEF'],
      surface: 'rgba(250,253,252,0.78)',
      surfaceAlt: 'rgba(226,238,237,0.66)',
      text: '#1F2A2C',
      muted: '#5F7377',
      subtle: '#93A6A9',
      line: 'rgba(60,96,102,0.18)',
      indigo: '#2F6F7A',
      indigoSoft: '#DFEDEE',
      green: '#2F7A68',
      greenSoft: '#DFEEEA',
      amber: '#B0733A',
      red: '#B54B3C',
      redSoft: '#F5E5E1',
      sky: '#4E7F94',
      skySoft: '#E3EEF3',
      violet: '#6C5E96',
      violetSoft: '#EAE7F3',
      teal: '#2F7F86',
      tealSoft: '#DFEEEF',
      onAccent: '#F7FBFA',
      overlay: 'rgba(18,32,34,0.36)',
      shadow: '#22434A',
      todayTint: '#E7F1F1',
      hero: ['#2C6470', '#2F6F7A', '#3A7F86'],
      accent: '#2F6F7A',
      accentSoft: '#DFEDEE',
      glass: 'rgba(250,253,252,0.58)',
      glassStrong: 'rgba(250,253,252,0.74)',
      glassBorder: 'rgba(255,255,255,0.70)',
      glassHighlight: 'rgba(255,255,255,0.92)',
      navBg: 'rgba(250,253,252,0.62)',
      navBorder: 'rgba(255,255,255,0.76)',
      glow1: 'rgba(47,111,122,0.08)',
      glow2: 'rgba(78,127,148,0.07)',
      heroShadow: 'rgba(32,64,72,0.20)',
    },
  },
  {
    id: 'inkjade',
    name: '墨玉流光',
    en: 'Ink Jade',
    tagline: '深色 · 墨玉青瓷 · 克制冷峻',
    kind: 'dark',
    defaultAccent: 'teal',
    swatches: ['#12181A', '#1C2427', '#86C3B0', '#EDF2F0'],
    preview: {
      bg: '#12181A',
      surface: '#1C2427',
      hero: ['#1E3A38', '#254A45', '#2C5A52'],
      accent: '#86C3B0',
      text: '#EDF2F0',
    },
    colors: {
      background: '#12181A',
      canvas: ['#171E21', '#12181A', '#0E1315'],
      surface: 'rgba(28,36,39,0.76)',
      surfaceAlt: 'rgba(36,46,49,0.64)',
      text: '#EDF2F0',
      muted: '#A9B6B3',
      subtle: '#77857F',
      line: 'rgba(255,255,255,0.11)',
      indigo: '#86C3B0',
      indigoSoft: 'rgba(134,195,176,0.16)',
      green: '#86C3B0',
      greenSoft: 'rgba(134,195,176,0.16)',
      amber: '#D2A25E',
      red: '#DB7A6B',
      redSoft: 'rgba(219,122,107,0.16)',
      sky: '#8AB0AE',
      skySoft: 'rgba(138,176,174,0.16)',
      violet: '#A99BD0',
      violetSoft: 'rgba(169,155,208,0.16)',
      teal: '#86B8B5',
      tealSoft: 'rgba(134,184,181,0.16)',
      onAccent: '#0E241E',
      overlay: 'rgba(0,0,0,0.50)',
      shadow: '#000000',
      todayTint: 'rgba(134,195,176,0.12)',
      hero: ['#1E3A38', '#254A45', '#2C5A52'],
      accent: '#86C3B0',
      accentSoft: 'rgba(134,195,176,0.16)',
      glass: 'rgba(28,36,39,0.52)',
      glassStrong: 'rgba(28,36,39,0.72)',
      glassBorder: 'rgba(255,255,255,0.14)',
      glassHighlight: 'rgba(255,255,255,0.20)',
      navBg: 'rgba(28,36,39,0.66)',
      navBorder: 'rgba(255,255,255,0.16)',
      glow1: 'rgba(134,195,176,0.06)',
      glow2: 'rgba(210,162,94,0.06)',
      heroShadow: 'rgba(0,0,0,0.40)',
    },
  },
]

/**
 * 方案 A「清透湖蓝」：白色实心卡片 + 大而软的投影 + 湖蓝主色。
 * 浅色 / 深色各一套，跟随系统自动切换。
 */
export const CLEAN_PALETTES: ThemePalette[] = [
  {
    id: 'clean',
    name: '清透湖蓝',
    en: 'Clear Lake',
    tagline: '默认 · 清透湖蓝 · 浅色',
    kind: 'light',
    defaultAccent: 'lake',
    swatches: ['#EDF4FB', '#FFFFFF', '#1E7BDB', '#16202C'],
    preview: {
      bg: '#EDF4FB',
      surface: '#FFFFFF',
      hero: ['#4B9CF0', '#1E7BDB', '#155FAE'],
      accent: '#1E7BDB',
      text: '#16202C',
    },
    colors: {
      background: '#EDF4FB',
      canvas: ['#EDF4FB', '#F5F8FC', '#F3F6FA'],
      surface: '#FFFFFF',
      surfaceAlt: '#F1F4F8',
      text: '#16202C',
      muted: '#687687',
      subtle: '#9AA5B3',
      line: 'rgba(22,40,66,0.07)',
      indigo: '#1E7BDB',
      indigoSoft: '#E7F1FD',
      green: '#1C9C77',
      greenSoft: '#E4F5EE',
      amber: '#C07A17',
      red: '#D45B47',
      redSoft: '#FBE7E3',
      sky: '#1E7BDB',
      skySoft: '#E7F1FD',
      violet: '#6B5BD2',
      violetSoft: '#EEECFB',
      teal: '#128A94',
      tealSoft: '#E1F4F5',
      onAccent: '#FFFFFF',
      overlay: 'rgba(14,25,42,0.36)',
      shadow: '#0B1F3A',
      todayTint: '#E7F1FD',
      hero: ['#4B9CF0', '#1E7BDB', '#155FAE'],
      accent: '#1E7BDB',
      accentSoft: '#E7F1FD',
      glass: '#FFFFFF',
      glassStrong: '#FFFFFF',
      glassBorder: 'rgba(22,40,66,0.07)',
      glassHighlight: 'rgba(255,255,255,0.0)',
      navBg: '#FFFFFF',
      navBorder: 'rgba(22,40,66,0.06)',
      glow1: 'rgba(30,123,219,0)',
      glow2: 'rgba(30,123,219,0)',
      heroShadow: 'rgba(23,43,77,0.16)',
    },
  },
  {
    id: 'cleanNight',
    name: '湖蓝夜色',
    en: 'Lake Night',
    tagline: '默认 · 湖蓝夜色 · 深色',
    kind: 'dark',
    defaultAccent: 'lake',
    swatches: ['#0D131A', '#171D25', '#4FA3F5', '#E9EEF4'],
    preview: {
      bg: '#0D131A',
      surface: '#171D25',
      hero: ['#6BB4F7', '#4FA3F5', '#3A8FE6'],
      accent: '#4FA3F5',
      text: '#E9EEF4',
    },
    colors: {
      background: '#0D131A',
      canvas: ['#111A24', '#0D131A', '#0B1016'],
      surface: '#171D25',
      surfaceAlt: '#1F2732',
      text: '#E9EEF4',
      muted: '#8C99A8',
      subtle: '#69778A',
      line: 'rgba(255,255,255,0.07)',
      indigo: '#4FA3F5',
      indigoSoft: 'rgba(79,163,245,0.16)',
      green: '#3DBE97',
      greenSoft: 'rgba(61,190,151,0.14)',
      amber: '#E3A24B',
      red: '#E2776A',
      redSoft: 'rgba(226,119,106,0.15)',
      sky: '#4FA3F5',
      skySoft: 'rgba(79,163,245,0.16)',
      violet: '#9C8CF0',
      violetSoft: 'rgba(156,140,240,0.15)',
      teal: '#3BB8C4',
      tealSoft: 'rgba(59,184,196,0.14)',
      onAccent: '#08131F',
      overlay: 'rgba(0,0,0,0.5)',
      shadow: '#000000',
      todayTint: 'rgba(79,163,245,0.12)',
      hero: ['#6BB4F7', '#4FA3F5', '#3A8FE6'],
      accent: '#4FA3F5',
      accentSoft: 'rgba(79,163,245,0.16)',
      glass: '#171D25',
      glassStrong: '#171D25',
      glassBorder: 'rgba(255,255,255,0.07)',
      glassHighlight: 'rgba(255,255,255,0.0)',
      navBg: '#171D25',
      navBorder: 'rgba(255,255,255,0.06)',
      glow1: 'rgba(79,163,245,0)',
      glow2: 'rgba(79,163,245,0)',
      heroShadow: 'rgba(0,0,0,0.4)',
    },
  },
]

/** 全部调色板（含已闲置的旧纸本体系），仅用于查找与旧数据迁移 */
export const THEME_PALETTES: ThemePalette[] = [
  ...CLEAN_PALETTES,
  ...LEGACY_THEME_PALETTES,
]

export const DEFAULT_PALETTE_ID: ThemePaletteId = 'clean'
export const DEFAULT_LIGHT_PALETTE_ID: ThemePaletteId = 'clean'
export const DEFAULT_DARK_PALETTE_ID: ThemePaletteId = 'cleanNight'

export const LEGACY_PALETTE_MIGRATION: Record<LegacyThemePaletteId, ThemePaletteId> = {
  fresh: 'ocean',
  warm: 'paper',
  ink: 'inkjade',
  neon: 'paperNight',
  mist: 'ocean',
}

export function migratePaletteId(id: string | undefined | null): ThemePaletteId | null {
  if (!id) return null
  if (THEME_PALETTES.some((theme) => theme.id === id)) return id as ThemePaletteId
  if (id in LEGACY_PALETTE_MIGRATION) return LEGACY_PALETTE_MIGRATION[id as LegacyThemePaletteId]
  return null
}

export function getThemePalette(id: ThemePaletteId): ThemePalette {
  return THEME_PALETTES.find((palette) => palette.id === id) ?? THEME_PALETTES[0]
}

export const OCEAN_COLORS: ThemeColors = THEME_PALETTES[0].colors
export const AURORA_COLORS: ThemeColors = THEME_PALETTES.find((item) => item.id === 'inkjade')!.colors

export const lightColors: ThemeColors = OCEAN_COLORS
export const darkColors: ThemeColors = AURORA_COLORS

/** @deprecated 旧纸本课程色，已闲置 */
export const LEGACY_LIGHT_COURSE_COLORS: CourseColor[] = [
  { bg: '#DCE8E0', text: '#24463C', bar: '#3C6B5B' },
  { bg: '#F0E2D5', text: '#6B3F26', bar: '#B66A35' },
  { bg: '#E4E0EC', text: '#473D60', bar: '#71608F' },
  { bg: '#E7E4D2', text: '#5A5226', bar: '#8E7C38' },
  { bg: '#DDE6E8', text: '#2D4A51', bar: '#507A83' },
  { bg: '#F1DFDE', text: '#6A3633', bar: '#A6574F' },
  { bg: '#E5E8DC', text: '#3F4A34', bar: '#667953' },
  { bg: '#EFE5CF', text: '#634B22', bar: '#A47A37' },
]

/** @deprecated 旧纸本课程色，已闲置 */
export const LEGACY_DARK_COURSE_COLORS: CourseColor[] = [
  { bg: '#25382F', text: '#D8E9DF', bar: '#78A68F' },
  { bg: '#3D2C20', text: '#F0DDD0', bar: '#C68B5E' },
  { bg: '#2F2A3D', text: '#E4DEF1', bar: '#9B87BC' },
  { bg: '#37351F', text: '#ECE7C9', bar: '#B5A55F' },
  { bg: '#24363B', text: '#D8E7EA', bar: '#7CA6AF' },
  { bg: '#3B2828', text: '#EEDBDA', bar: '#C27A71' },
  { bg: '#2C3629', text: '#DEE7D7', bar: '#8EA87A' },
  { bg: '#3B3221', text: '#EDE1C7', bar: '#C29856' },
]

/** 清透湖蓝 · 浅色课程色（粉彩底 + 深色字） */
export const lightCourseColors: CourseColor[] = [
  { bg: '#E3EEFD', text: '#1C5FAE', bar: '#1E7BDB' },
  { bg: '#DFF3EA', text: '#1A7A5C', bar: '#1C9C77' },
  { bg: '#FBEEDB', text: '#9A6210', bar: '#C07A17' },
  { bg: '#ECE9FB', text: '#5848C0', bar: '#6B5BD2' },
  { bg: '#DDF2F4', text: '#0E7780', bar: '#128A94' },
  { bg: '#FBE5E1', text: '#A8473A', bar: '#D45B47' },
  { bg: '#E1F0F8', text: '#1B6E93', bar: '#2A93C4' },
  { bg: '#F3E8F6', text: '#7C3F8C', bar: '#A55BB8' },
]

/** 清透湖蓝 · 深色课程色（半透明底 + 浅色字） */
export const darkCourseColors: CourseColor[] = [
  { bg: 'rgba(79,163,245,0.20)', text: '#B4D5FB', bar: '#4FA3F5' },
  { bg: 'rgba(61,190,151,0.18)', text: '#9FE3CE', bar: '#3DBE97' },
  { bg: 'rgba(227,162,75,0.18)', text: '#F0C687', bar: '#E3A24B' },
  { bg: 'rgba(156,140,240,0.20)', text: '#C9BEFA', bar: '#9C8CF0' },
  { bg: 'rgba(59,184,196,0.18)', text: '#A6E2E8', bar: '#3BB8C4' },
  { bg: 'rgba(226,119,106,0.18)', text: '#F3B3AA', bar: '#E2776A' },
  { bg: 'rgba(56,160,205,0.18)', text: '#A6D6EF', bar: '#389FCC' },
  { bg: 'rgba(170,100,196,0.20)', text: '#DDB8EC', bar: '#AA64C4' },
]

export const colors = lightColors
export const COURSE_COLORS = lightCourseColors

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
}
