import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import type { BlurTint } from 'expo-blur'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '../state/ThemeProvider'
import { cleanShadow } from '../theme/clean'
import {
  PAPER_BODY_FONT,
  PAPER_LABEL_FONT,
  PAPER_RADIUS,
  PAPER_SPACE,
  PAPER_TYPE,
} from '../theme/paper'
import { PressableScale } from './PressableScale'

export type GlassTargetRef = RefObject<ComponentRef<typeof View> | null>

const GlassBackdropContext = createContext<GlassTargetRef | null>(null)

export function GlassBackdropProvider({
  targetRef,
  children,
}: {
  targetRef: GlassTargetRef
  children: ReactNode
}) {
  return (
    <GlassBackdropContext.Provider value={targetRef}>
      {children}
    </GlassBackdropContext.Provider>
  )
}

export function useGlassBackdrop() {
  return useContext(GlassBackdropContext)
}

type GlassTone = 'paper' | 'moss' | 'dark'

/**
 * 「清透湖蓝」表面：白色（深色为深灰蓝）实心卡片 + 大而软的投影。
 * 旧的毛玻璃 / 高光渐变已闲置；保留原有 props 以兼容各页面。
 */
export function GlassSurface({
  children,
  style,
  contentStyle,
  onLayout,
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  contentStyle?: StyleProp<ViewStyle>
  blurTarget?: GlassTargetRef
  intensity?: number
  tint?: BlurTint
  tone?: GlassTone
  blur?: boolean
  fill?: string
  rim?: string
  overlayColors?: readonly [string, string, string]
  onLayout?: (event: LayoutChangeEvent) => void
}) {
  const { colors, mode } = useTheme()
  const flat = StyleSheet.flatten(style) ?? {}
  const radius = typeof flat.borderRadius === 'number' ? flat.borderRadius : PAPER_RADIUS.xl
  const stretch = typeof flat.height === 'number' || flat.flex != null

  return (
    <View
      onLayout={onLayout}
      style={[
        style,
        styles.shadowHost,
        {
          backgroundColor: 'transparent',
          borderWidth: 0,
          overflow: 'visible',
          borderRadius: radius,
          boxShadow: cleanShadow(mode),
        },
      ]}
    >
      <View
        style={[
          styles.surfaceClip,
          { borderRadius: radius, backgroundColor: colors.surface },
          stretch && styles.fill,
        ]}
      >
        <View style={[styles.surfaceContent, contentStyle]}>{children}</View>
      </View>
    </View>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

export function GlassSegmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  style?: StyleProp<ViewStyle>
  blurTarget?: GlassTargetRef
  intensity?: number
}) {
  const { colors, mode, motion } = useTheme()
  const [trackWidth, setTrackWidth] = useState(0)
  const count = options.length
  const slot = trackWidth > 0 && count > 0 ? trackWidth / count : 0
  const activeIndex = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  )
  const lensX = useSharedValue(0)
  const stretch = useSharedValue(1)
  const squash = useSharedValue(1)

  useEffect(() => {
    if (slot <= 0) return
    lensX.value = withSpring(activeIndex * slot, motion.springSnappy)
    stretch.value = withSequence(
      withTiming(1.03, { duration: 55 }),
      withSpring(1, { damping: 17, stiffness: 280, mass: 0.72 }),
    )
    squash.value = withSequence(
      withTiming(0.94, { duration: 55 }),
      withSpring(1, { damping: 17, stiffness: 280, mass: 0.72 }),
    )
  }, [activeIndex, lensX, motion.springSnappy, slot, squash, stretch])

  const lensStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: lensX.value },
      { scaleX: stretch.value },
      { scaleY: squash.value },
    ],
  }))

  return (
    <View
      style={[styles.segShell, { backgroundColor: colors.surfaceAlt }, style]}
      onLayout={(event) => setTrackWidth(Math.floor(event.nativeEvent.layout.width))}
    >
      <View style={styles.segTrack}>
        {slot > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segLens,
              {
                width: Math.max(slot - 8, 0),
                backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.10)' : colors.surface,
                boxShadow:
                  mode === 'dark'
                    ? '0px 2px 8px rgba(0,0,0,0.30)'
                    : '0px 2px 8px rgba(23,43,77,0.08)',
              },
              lensStyle,
            ]}
          />
        ) : null}
        {options.map((item) => {
          const active = item.value === value
          return (
            <PressableScale
              key={item.value}
              scaleTo={0.96}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) onChange(item.value)
              }}
              style={styles.segOption}
            >
              {item.icon ? <View style={styles.segOptionIcon}>{item.icon}</View> : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.segLabel,
                  { color: active ? colors.indigo : colors.muted },
                  active && styles.segLabelActive,
                ]}
              >
                {item.label}
              </Text>
            </PressableScale>
          )
        })}
      </View>
    </View>
  )
}

export function PaperTabs<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  style?: StyleProp<ViewStyle>
}) {
  const { colors, motion } = useTheme()
  const [width, setWidth] = useState(0)
  const count = options.length
  const slot = width > 0 && count > 0 ? width / count : 0
  const activeIndex = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  )
  const underlineX = useSharedValue(0)

  useEffect(() => {
    if (slot <= 0) return
    underlineX.value = withSpring(activeIndex * slot, motion.springSnappy)
  }, [activeIndex, motion.springSnappy, slot, underlineX])

  const underlineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: underlineX.value }],
  }))

  return (
    <View
      style={[styles.paperTabs, { borderBottomColor: colors.line }, style]}
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
    >
      {slot > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.paperTabLine,
            {
              width: Math.max(slot - 30, 16),
              backgroundColor: colors.indigo,
            },
            underlineStyle,
          ]}
        />
      ) : null}
      {options.map((item) => {
        const active = item.value === value
        return (
          <PressableScale
            key={item.value}
            scaleTo={0.97}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) onChange(item.value)
            }}
            style={styles.paperTab}
          >
            <Text
              style={[
                styles.paperTabText,
                { color: active ? colors.indigo : colors.muted },
                active && styles.paperTabTextActive,
              ]}
            >
              {item.label}
            </Text>
          </PressableScale>
        )
      })}
    </View>
  )
}

export function PaperLedger({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { colors, mode } = useTheme()
  return (
    <View
      style={[
        styles.ledger,
        {
          backgroundColor: colors.surface,
          boxShadow: cleanShadow(mode),
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function PaperSectionHeader({
  title,
  note,
  onPress,
  style,
}: {
  title: string
  note?: string
  onPress?: () => void
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const content = (
    <View style={[styles.sectionHeader, style]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {note ? (
        <Text style={[styles.sectionNote, { color: onPress ? colors.indigo : colors.subtle }]}>
          {note}
        </Text>
      ) : null}
    </View>
  )
  if (!onPress) return content
  return (
    <PressableScale scaleTo={0.985} onPress={onPress} accessibilityRole="button">
      {content}
    </PressableScale>
  )
}

export function PaperPageHeader({
  micro,
  title,
  subtitle,
  right,
}: {
  micro: string
  title: string
  subtitle?: string
  right?: ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.pageHeader}>
      <View style={styles.pageHeaderMain}>
        <Text style={[styles.pageMicro, { color: colors.muted }]} numberOfLines={2}>
          {micro}
        </Text>
        <Text style={[styles.pageTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.pageSubtitle, { color: colors.muted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  )
}

export const paperText = StyleSheet.create({
  serif: { fontFamily: PAPER_BODY_FONT },
  body: { fontSize: PAPER_TYPE.body, fontFamily: PAPER_BODY_FONT },
  label: { fontSize: PAPER_TYPE.label, fontFamily: PAPER_LABEL_FONT },
})

const styles = StyleSheet.create({
  shadowHost: {
    position: 'relative',
  },
  surfaceClip: {
    position: 'relative',
    overflow: 'hidden',
    minHeight: 1,
  },
  surfaceContent: { position: 'relative' },
  fill: { flex: 1 },
  segShell: { borderRadius: 18 },
  segTrack: {
    height: 42,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  segLens: {
    position: 'absolute',
    zIndex: 1,
    left: 4,
    top: 4,
    bottom: 4,
    borderRadius: 14,
  },
  segOption: {
    flex: 1,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 4,
  },
  segOptionIcon: { alignItems: 'center', justifyContent: 'center' },
  segLabel: {
    fontFamily: PAPER_LABEL_FONT,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  segLabelActive: { fontWeight: '700' },
  paperTabs: {
    height: 42,
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  paperTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  paperTabText: {
    fontFamily: PAPER_LABEL_FONT,
    fontSize: 13,
    fontWeight: '600',
  },
  paperTabTextActive: { fontWeight: '700' },
  paperTabLine: {
    position: 'absolute',
    bottom: -1,
    left: 15,
    height: 2.5,
    borderRadius: 2,
    opacity: 0.92,
  },
  ledger: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 2,
  },
  sectionTitle: {
    fontFamily: PAPER_BODY_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  sectionNote: {
    fontFamily: PAPER_LABEL_FONT,
    fontSize: 13,
    fontWeight: '600',
  },
  pageHeader: {
    paddingTop: PAPER_SPACE.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: PAPER_SPACE.md,
  },
  pageHeaderMain: { flex: 1, minWidth: 0 },
  pageMicro: {
    fontFamily: PAPER_BODY_FONT,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  pageTitle: {
    marginTop: 4,
    fontFamily: PAPER_BODY_FONT,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  pageSubtitle: {
    marginTop: 2,
    fontFamily: PAPER_BODY_FONT,
    fontSize: 13,
    lineHeight: 18,
  },
})
