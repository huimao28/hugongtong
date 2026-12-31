import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import {
  ArrowLeft,
  Check,
  Moon,
  RotateCcw,
  Smartphone,
  Sun,
  type LucideIcon,
} from 'lucide-react-native'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Card, ListRow, RoundButton, SectionHeader } from '../components/CleanUI'
import { PressableScale } from '../components/PressableScale'
import { useTheme } from '../state/ThemeProvider'
import type { ThemeAccentId, ThemeModeSetting } from '../theme'
import { CLEAN_FONT, type CleanTone } from '../theme/clean'

const MODE_OPTIONS: {
  id: ThemeModeSetting
  name: string
  desc: string
  icon: LucideIcon
  tone: CleanTone
}[] = [
  { id: 'system', name: '跟随系统', desc: '随手机浅色 / 深色自动切换', icon: Smartphone, tone: 'blue' },
  { id: 'light', name: '浅色', desc: '清透湖蓝 · 白天', icon: Sun, tone: 'amber' },
  { id: 'dark', name: '深色', desc: '湖蓝夜色 · 夜间护眼', icon: Moon, tone: 'violet' },
]

export default function AppearanceScreen() {
  const {
    mode,
    modeSetting,
    colors,
    accentId,
    accentOptions,
    setModeSetting,
    setAccentId,
    resetAppearance,
  } = useTheme()
  const insets = useSafeAreaInsets()

  const activeAccent = accentOptions.find((item) => item.id === accentId) ?? accentOptions[0]

  return (
    <View style={styles.root}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <RoundButton
            icon={ArrowLeft}
            onPress={() => {
              if (router.canGoBack()) router.back()
              else router.replace('/(tabs)/profile')
            }}
            label="返回"
          />
          <Text style={[styles.title, { color: colors.text }]}>外观</Text>
        </View>

        <SectionHeader title="显示模式" style={styles.firstSection} />
        <Card style={styles.listCard}>
          {MODE_OPTIONS.map((item, index) => {
            const active = modeSetting === item.id
            return (
              <ListRow
                key={item.id}
                icon={item.icon}
                tone={item.tone}
                title={item.name}
                subtitle={item.desc}
                right={
                  active ? (
                    <View style={[styles.checkDot, { backgroundColor: colors.indigoSoft }]}>
                      <Check size={15} color={colors.indigo} strokeWidth={2.6} />
                    </View>
                  ) : null
                }
                last={index === MODE_OPTIONS.length - 1}
                onPress={() => setModeSetting(item.id)}
              />
            )
          })}
        </Card>

        <SectionHeader title="主色" note={activeAccent?.name} noteMuted />
        <Card padded style={styles.accentCard}>
          <View style={styles.accentRow}>
            {accentOptions.map((item) => {
              const active = accentId === item.id
              const variant = mode === 'dark' ? item.dark : item.light
              return (
                <PressableScale
                  key={item.id}
                  scaleTo={0.93}
                  onPress={() => setAccentId(item.id as ThemeAccentId)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`主色 ${item.name}`}
                  style={styles.accentItem}
                >
                  <View
                    style={[
                      styles.accentRing,
                      { borderColor: active ? variant.color : 'transparent' },
                    ]}
                  >
                    <View style={[styles.accentDot, { backgroundColor: variant.color }]}>
                      {active ? (
                        <Check size={18} color={variant.on} strokeWidth={2.8} />
                      ) : null}
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.accentName,
                      { color: active ? colors.text : colors.muted },
                      active && styles.accentNameActive,
                    ]}
                  >
                    {item.name}
                  </Text>
                </PressableScale>
              )
            })}
          </View>
        </Card>

        <SectionHeader title="更多" />
        <Card style={styles.listCard}>
          <ListRow
            icon={RotateCcw}
            tone="neutral"
            title="恢复默认外观"
            subtitle="跟随系统 · 湖蓝"
            last
            onPress={resetAppearance}
          />
        </Card>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  title: {
    fontFamily: CLEAN_FONT.body,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  firstSection: { marginTop: 16 },
  listCard: { paddingHorizontal: 14, paddingVertical: 4 },
  checkDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentCard: { paddingTop: 14, paddingBottom: 12 },
  accentRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  accentItem: { alignItems: 'center', gap: 6, flex: 1 },
  accentRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentDot: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentName: {
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    fontWeight: '500',
  },
  accentNameActive: { fontWeight: '700' },
})
