import type { ReactNode } from 'react'
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { ChevronRight, type LucideIcon } from 'lucide-react-native'
import { useTheme } from '../state/ThemeProvider'
import {
  CLEAN_FONT,
  CLEAN_RADIUS,
  cleanShadow,
  cleanTone,
  type CleanTone,
} from '../theme/clean'
import { PressableScale } from './PressableScale'

/** 清透湖蓝 · 白色实心卡片 + 大而软的投影 */
export function Card({
  children,
  style,
  padded = false,
  padding,
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  padded?: boolean
  padding?: number
}) {
  const { colors, mode } = useTheme()
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          boxShadow: cleanShadow(mode),
          ...(padded ? { padding: 16 } : null),
          ...(padding != null ? { padding } : null),
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function IconTile({
  icon: Icon,
  tone = 'blue',
  size = 40,
  iconSize = 19,
  strokeWidth = 1.9,
}: {
  icon: LucideIcon
  tone?: CleanTone
  size?: 38 | 40 | 44
  iconSize?: number
  strokeWidth?: number
}) {
  const { colors } = useTheme()
  const { fg, bg } = cleanTone(tone, colors)
  const radius = size >= 44 ? 15 : size >= 40 ? 13 : 12
  return (
    <View
      style={[
        styles.iconTile,
        { width: size, height: size, borderRadius: radius, backgroundColor: bg },
      ]}
    >
      <Icon size={iconSize} color={fg} strokeWidth={strokeWidth} />
    </View>
  )
}

export function Chip({
  label,
  tone = 'neutral',
}: {
  label: string
  tone?: 'act' | 'ok' | 'warn' | 'neutral'
}) {
  const { colors } = useTheme()
  let bg: string = colors.surfaceAlt
  let fg: string = colors.muted
  if (tone === 'act') {
    bg = colors.indigoSoft
    fg = colors.indigo
  } else if (tone === 'ok') {
    bg = colors.greenSoft
    fg = colors.green
  } else if (tone === 'warn') {
    bg = colors.amber + '22'
    fg = colors.amber
  }
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={[styles.chipText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export function SectionHeader({
  title,
  note,
  onPress,
  noteMuted = false,
  style,
}: {
  title: string
  note?: string
  onPress?: () => void
  noteMuted?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const body = (
    <View style={[styles.sectionHeader, style]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {note ? (
        <Text
          style={[
            styles.sectionNote,
            { color: onPress ? colors.indigo : colors.subtle },
            noteMuted && !onPress && { fontWeight: '500' },
          ]}
        >
          {note}
        </Text>
      ) : null}
    </View>
  )
  if (!onPress) return body
  return (
    <PressableScale scaleTo={0.985} onPress={onPress} hitSlop={6} accessibilityRole="button">
      {body}
    </PressableScale>
  )
}

/** 右上角圆角按钮（40×40 圆形白卡 + 软投影） */
export function RoundButton({
  icon: Icon,
  onPress,
  label,
  color,
  size = 40,
  iconSize = 19,
}: {
  icon: LucideIcon
  onPress?: () => void
  label?: string
  color?: string
  size?: number
  iconSize?: number
}) {
  const { colors, mode } = useTheme()
  const inner = (
    <View
      style={[
        styles.roundBtn,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.surface,
          boxShadow: cleanShadow(mode),
        },
      ]}
    >
      <Icon size={iconSize} color={color ?? colors.muted} strokeWidth={1.9} />
    </View>
  )
  if (!onPress) return inner
  return (
    <PressableScale
      scaleTo={0.92}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      {inner}
    </PressableScale>
  )
}

/** 列表行：图标块 + 标题 / 副标题 + 右侧内容 + 箭头 */
export function ListRow({
  icon,
  iconNode,
  tone = 'blue',
  title,
  subtitle,
  right,
  onPress,
  onLongPress,
  delayLongPress = 320,
  showChevron = false,
  last = false,
  titleColor,
}: {
  icon?: LucideIcon
  iconNode?: ReactNode
  tone?: CleanTone
  title: string
  subtitle?: string
  right?: ReactNode
  onPress?: () => void
  onLongPress?: () => void
  delayLongPress?: number
  showChevron?: boolean
  last?: boolean
  titleColor?: string
}) {
  const { colors } = useTheme()
  const content = (
    <>
      {iconNode ?? (icon ? <IconTile icon={icon} tone={tone} size={38} iconSize={18} /> : null)}
      <View style={styles.rowMain}>
        <Text
          style={[styles.rowTitle, { color: titleColor ?? colors.text }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {showChevron ? <ChevronRight size={16} color={colors.subtle} /> : null}
    </>
  )
  if (!onPress && !onLongPress) {
    return (
      <View style={[styles.row, !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
        {content}
      </View>
    )
  }
  return (
    <PressableScale
      scaleTo={0.99}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      style={[
        styles.row,
        !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
      {content}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: CLEAN_RADIUS.card,
  },
  iconTile: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    flexShrink: 0,
  },
  chipText: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 2,
  },
  sectionTitle: {
    fontFamily: CLEAN_FONT.body,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  sectionNote: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 13,
    fontWeight: '600',
  },
  roundBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
  rowSub: {
    marginTop: 1,
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    lineHeight: 17,
  },
})
