import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { BlurView } from 'expo-blur'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import {
  Droplets,
  House,
  LayoutGrid,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native'
import { useTheme } from '../state/ThemeProvider'
import { PAPER_FONT } from '../theme/paper'
import { PressableScale } from './PressableScale'
import { useGlassBackdrop } from './PaperUI'
import { useTabBlurTarget } from './TabBlurTarget'

const TAB_ORDER = ['today', 'life', 'services', 'profile'] as const
type TabName = (typeof TAB_ORDER)[number]

const TAB_META: Record<TabName, { label: string; icon: LucideIcon }> = {
  today: { label: '今日', icon: House },
  life: { label: '生活', icon: Droplets },
  services: { label: '服务', icon: LayoutGrid },
  profile: { label: '我的', icon: UserRound },
}

interface CapsuleTabBarProps {
  state: {
    index: number
    routes: { key: string; name: string }[]
  }
  navigateToTab: (routeKey: string) => void
  insets: { bottom: number }
}

function TabButton({
  routeKey,
  name,
  focused,
  onPress,
}: {
  routeKey: string
  name: TabName
  focused: boolean
  onPress: () => void
}) {
  const { colors, mode, motion } = useTheme()
  const meta = TAB_META[name]
  const Icon = meta.icon
  // 深色底栏上主色偏暗，选中态用更亮的蓝保证对比度
  const activeColor = mode === 'dark' ? '#8CC5FF' : colors.indigo
  const progress = useSharedValue(focused ? 1 : 0)

  useEffect(() => {
    progress.value = withSpring(focused ? 1 : 0, motion.springSnappy)
  }, [focused, motion.springSnappy, progress])

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -1.2 * progress.value },
      { scale: 0.96 + progress.value * 0.04 },
    ],
  }))

  return (
    <PressableScale
      key={routeKey}
      scaleTo={0.9}
      accessibilityRole="tab"
      accessibilityLabel={meta.label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.View style={[styles.tabInner, contentStyle]}>
        <Icon
          size={19}
          color={focused ? activeColor : colors.muted}
          strokeWidth={focused ? 2.15 : 1.8}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { color: focused ? activeColor : colors.muted },
            focused && styles.labelActive,
          ]}
        >
          {meta.label}
        </Text>
      </Animated.View>
    </PressableScale>
  )
}

/**
 * 悬浮胶囊底栏（接手前的透明毛玻璃版）：
 * 半透明胶囊 + BlurView 实时模糊下方透出的页面内容；
 * 选中项为浅色胶囊底（主色软底 + 主色图标文字）。
 */
export function CapsuleTabBar({ state, navigateToTab, insets }: CapsuleTabBarProps) {
  const { mode, motion } = useTheme()
  const backdrop = useGlassBackdrop()
  const [barWidth, setBarWidth] = useState(0)
  const activeRoute = state.routes[state.index]
  // 当前 tab 的页面内容 BlurTarget（底栏不在 BlurTarget 里面，避免 RenderNode 自引用崩溃）
  const tabBlurTarget = useTabBlurTarget(activeRoute?.name ?? '')
  const blurTarget = tabBlurTarget ?? backdrop ?? undefined
  const visibleRoutes = TAB_ORDER.map((name) =>
    state.routes.find((route) => route.name === name),
  ).filter((route): route is { key: string; name: TabName } => Boolean(route))
  const activeIndex = visibleRoutes.findIndex((route) => route.key === activeRoute?.key)
  const count = visibleRoutes.length
  const slot = barWidth > 0 && count > 0 ? barWidth / count : 0
  const indicatorX = useSharedValue(0)
  const stretch = useSharedValue(1)
  const squash = useSharedValue(1)
  const indicatorOpacity = useSharedValue(activeIndex >= 0 ? 1 : 0)

  useEffect(() => {
    if (activeIndex < 0) {
      indicatorOpacity.value = withTiming(0, { duration: 140 })
      return
    }
    if (slot <= 0) return
    indicatorOpacity.value = withTiming(1, { duration: 140 })
    indicatorX.value = withSpring(activeIndex * slot, motion.springSnappy)
    stretch.value = withSequence(
      withTiming(1.08, { duration: 55 }),
      withSpring(1, { damping: 17, stiffness: 280, mass: 0.72 }),
    )
    squash.value = withSequence(
      withTiming(0.92, { duration: 55 }),
      withSpring(1, { damping: 17, stiffness: 280, mass: 0.72 }),
    )
  }, [activeIndex, indicatorOpacity, indicatorX, motion.springSnappy, slot, squash, stretch])

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    transform: [
      { translateX: indicatorX.value },
      { scaleX: stretch.value },
      { scaleY: squash.value },
    ],
  }))

  if (!visibleRoutes.length) return null

  const dark = mode === 'dark'
  // 选中胶囊：浅色用主色软底；深色用「深蓝玻璃」——主色半透明底 + 轻微内高光，避免发灰
  const indicatorFill = dark ? 'rgba(79,163,245,0.20)' : 'rgba(231,241,253,0.72)'
  const indicatorGradient = dark
    ? (['rgba(140,197,255,0.26)', 'rgba(79,163,245,0.06)', 'rgba(79,163,245,0.16)'] as const)
    : (['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0.28)'] as const)
  // 底栏本体：浅色是薄白 tint；深色是深色磨砂玻璃（深色底 + 很轻的顶部高光），不再用白色叠加层
  const shellOverlay = dark
    ? (['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.00)', 'rgba(255,255,255,0.02)'] as const)
    : (['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.01)', 'rgba(255,255,255,0.07)'] as const)

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) + 8 }]}
    >
      <View
        style={[
          styles.islandShadow,
          {
            boxShadow: dark
              ? '0px 12px 30px rgba(0,0,0,0.55)'
              : '0px 10px 26px rgba(23,43,77,0.12)',
          },
        ]}
      >
        <View
          style={[
            styles.islandClip,
            {
              borderColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.78)',
              backgroundColor: dark ? 'rgba(20,26,34,0.86)' : 'rgba(255,255,255,0.08)',
            },
          ]}
          onLayout={(event) => setBarWidth(Math.floor(event.nativeEvent.layout.width))}
        >
          {blurTarget ? (
            <BlurView
              pointerEvents="none"
              blurTarget={blurTarget}
              blurMethod="dimezisBlurViewSdk31Plus"
              intensity={dark ? 30 : 24}
              tint={dark ? 'dark' : 'default'}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <LinearGradient
            pointerEvents="none"
            colors={shellOverlay}
            locations={[0, 0.48, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.7)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[styles.specular, dark && styles.specularDark]}
          />

          <View style={styles.islandContent}>
            {slot > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.indicator,
                  {
                    width: Math.max(slot - 8, 0),
                    backgroundColor: indicatorFill,
                    borderColor: dark ? 'rgba(140,197,255,0.28)' : 'rgba(255,255,255,0.70)',
                    boxShadow: dark
                      ? '0px 2px 10px rgba(0,0,0,0.35)'
                      : '0px 4px 12px rgba(0,0,0,0.10)',
                  },
                  indicatorStyle,
                ]}
              >
                {blurTarget ? (
                  <BlurView
                    pointerEvents="none"
                    blurTarget={blurTarget}
                    blurMethod="dimezisBlurViewSdk31Plus"
                    intensity={dark ? 18 : 20}
                    tint={dark ? 'dark' : 'default'}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <LinearGradient
                  colors={indicatorGradient}
                  locations={[0, 0.5, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            ) : null}

            {visibleRoutes.map((route) => (
              <TabButton
                key={route.key}
                routeKey={route.key}
                name={route.name}
                focused={route.key === activeRoute?.key}
                onPress={() => {
                  if (route.key !== activeRoute?.key) navigateToTab(route.key)
                }}
              />
            ))}
          </View>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
    alignItems: 'center',
  },
  islandShadow: {
    alignSelf: 'stretch',
    marginHorizontal: 12,
    borderRadius: 29,
  },
  islandClip: {
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    overflow: 'hidden',
  },
  specular: {
    position: 'absolute',
    zIndex: 2,
    top: 0,
    left: 18,
    right: 18,
    height: 1,
    opacity: 0.72,
  },
  specularDark: { opacity: 0.16 },
  islandContent: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
    zIndex: 1,
  },
  indicator: {
    position: 'absolute',
    zIndex: 1,
    left: 4,
    top: 5,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    boxShadow: '0px 4px 12px rgba(0,0,0,0.10)',
  },
  tab: {
    flex: 1,
    zIndex: 3,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  label: {
    fontFamily: PAPER_FONT.label,
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  labelActive: { fontWeight: '700' },
})
