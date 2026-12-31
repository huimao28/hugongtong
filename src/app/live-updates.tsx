import { useCallback, useEffect, useMemo, useState } from 'react'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Play,
  Timer,
  WashingMachine,
  type LucideIcon,
} from 'lucide-react-native'
import {
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AnimatedSwitch } from '../components/AnimatedSwitch'
import { GlassSurface, PaperSectionHeader } from '../components/PaperUI'
import { PressableScale } from '../components/PressableScale'
import { showToast } from '../components/Toast'
import {
  getLiveSettings,
  getLiveStatus,
  getExactAlarmAllowed,
  kickLiveUpdates,
  loadLiveSettings,
  openExactAlarmSettings,
  openLivePromotionSettings,
  previewLiveKind,
  scheduleTestAlarm,
  setLiveSettings,
  subscribeLiveSettings,
  type LiveKind,
  type LiveUpdateSettings,
} from '../services/liveUpdates'
import { useTheme } from '../state/ThemeProvider'
import type { ThemeColors } from '../theme'
import { PAPER_BODY_FONT, PAPER_LABEL_FONT, PAPER_SERIF_FONT } from '../theme/paper'

const SCENES: { kind: LiveKind; icon: LucideIcon; label: string; sub: string; tint: string }[] = [
  {
    kind: 'class',
    icon: BookOpen,
    label: '上课提醒',
    sub: '上课前 30 分钟提醒，上课时显示还剩多久下课',
    tint: '#6366F1',
  },
  {
    kind: 'shower',
    icon: Droplets,
    label: '热水使用中',
    sub: '开始洗浴后显示已经用了多久',
    tint: '#0EA5E9',
  },
  {
    kind: 'laundry',
    icon: WashingMachine,
    label: '洗衣倒计时',
    sub: '洗衣订单洗涤中显示剩余时间',
    tint: '#F59E0B',
  },
]

export default function LiveUpdatesScreen() {
  const { colors, mode } = useTheme()
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const [status, setStatus] = useState(() => getLiveStatus())
  const [exactAlarm, setExactAlarm] = useState(() => getExactAlarmAllowed())
  const [settings, setSettingsState] = useState<LiveUpdateSettings>(() => getLiveSettings())

  useEffect(() => {
    void loadLiveSettings()
    const unsubscribe = subscribeLiveSettings(() => setSettingsState({ ...getLiveSettings() }))
    return unsubscribe
  }, [])

  const refreshStatus = useCallback(() => {
    setStatus(getLiveStatus())
    setExactAlarm(getExactAlarmAllowed())
  }, [])

  const openAlarmPermission = useCallback(async () => {
    const ok = await openExactAlarmSettings()
    if (!ok) await Linking.openSettings().catch(() => undefined)
  }, [])

  useFocusEffect(
    useCallback(() => {
      refreshStatus()
      kickLiveUpdates()
      return undefined
    }, [refreshStatus]),
  )

  const patch = (patchValue: Partial<LiveUpdateSettings>) => {
    void setLiveSettings(patchValue)
  }

  const requestPermission = async () => {
    if (Platform.OS !== 'android') return
    try {
      if (Number(Platform.Version) >= 33) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        )
        if (result === 'never_ask_again') {
          await Linking.openSettings().catch(() => undefined)
        }
      }
    } catch {
      /* 用户拒绝或系统不支持时保持未授权状态 */
    }
    refreshStatus()
    kickLiveUpdates()
  }

  const runTestAlarm = async () => {
    const result = await scheduleTestAlarm(15)
    if (result === 2) {
      showToast('15 秒后响，现在可以把 App 划掉')
      return
    }
    if (result === 1) {
      // 没给「闹钟和提醒」权限时，系统会把闹钟攒着发，15 秒能拖成 1~2 分钟，所以直接把人带到授权页
      showToast('还没允许「闹钟和提醒」，系统会拖到 1~2 分钟后才响。打开开关后回来再点一次')
      void openAlarmPermission()
      return
    }
    showToast('设不了闹钟，先开「后台提醒」')
  }

  const tryPreview = async (kind: LiveKind) => {
    const ok = await previewLiveKind(kind, colors.indigo)
    if (!ok) {
      showToast('当前环境不支持实时动态')
      return
    }
    showToast('已发送，下拉通知栏或锁屏看看')
  }

  const nativeReady = Boolean(status)
  const supported = Boolean(status?.supported)
  const notificationsEnabled = Boolean(status?.notificationsEnabled)
  const canPromote = Boolean(status?.canPromote)
  const sdkInt = status?.sdkInt ?? Number(Platform.Version || 0)
  // 还差哪几项：必须全部打开，实时动态才能正常用
  const missing: string[] = []
  if (!notificationsEnabled) missing.push('通知权限')
  if (supported && !canPromote) missing.push('实时活动')
  if (!exactAlarm) missing.push('后台提醒')

  const openSystemLiveSettings = useCallback(async () => {
    const ok = await openLivePromotionSettings()
    if (!ok) await Linking.openSettings().catch(() => undefined)
  }, [])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshStatus()
    })
    return () => sub.remove()
  }, [refreshStatus])

  return (
    <View style={styles.root}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <PressableScale onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <ChevronLeft size={20} color={colors.text} />
        </PressableScale>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>实时动态</Text>
          <Text style={styles.subtitle}>状态栏 · 通知栏 · 锁屏的常驻进度</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}
        showsVerticalScrollIndicator={false}
      >
        <GlassSurface style={styles.hero} contentStyle={styles.heroContent}>
          <Text style={styles.heroKicker}>LIVE UPDATES</Text>
          <Text style={styles.heroTitle}>不用打开应用，也能看见还剩多久</Text>
          <Text style={styles.heroBody}>
            上课提醒、正在洗浴和洗衣倒计时，会自己出现在状态栏、通知栏和锁屏上。
          </Text>

          <View style={styles.heroRows}>
            <View style={styles.heroRow}>
              <Text style={styles.heroRowLabel}>系统</Text>
              <Text
                style={[
                  styles.heroRowValue,
                  supported && { color: canPromote ? colors.green : colors.amber },
                ]}
              >
                {!nativeReady
                  ? `Android ${sdkInt}`
                  : supported
                    ? `Android ${sdkInt} · ${canPromote ? '已允许实时活动' : '未允许实时活动'}`
                    : `Android ${sdkInt} · 显示为普通常驻通知`}
              </Text>
            </View>
            <View style={styles.heroRow}>
              <Text style={styles.heroRowLabel}>通知权限</Text>
              <Text
                style={[
                  styles.heroRowValue,
                  { color: notificationsEnabled ? colors.green : colors.amber },
                ]}
              >
                {notificationsEnabled ? '已开启' : '未开启'}
              </Text>
            </View>
            <PressableScale
              onPress={() => void openSystemLiveSettings()}
              style={styles.heroRow}
              scaleTo={0.98}
            >
              <Text style={styles.heroRowLabel}>实时活动</Text>
              <View style={styles.heroRowValueWrap}>
                <Text
                  style={[
                    styles.heroRowValue,
                    { color: canPromote ? colors.green : colors.amber },
                  ]}
                >
                  {canPromote ? '已允许' : '去系统里开启'}
                </Text>
                <ChevronRight size={13} color={colors.muted} />
              </View>
            </PressableScale>
            <PressableScale
              onPress={() => void openAlarmPermission()}
              style={styles.heroRow}
              scaleTo={0.98}
            >
              <Text style={styles.heroRowLabel}>后台提醒</Text>
              <View style={styles.heroRowValueWrap}>
                <Text
                  style={[
                    styles.heroRowValue,
                    { color: exactAlarm ? colors.green : colors.amber },
                  ]}
                >
                  {exactAlarm ? '已允许' : '去允许闹钟'}
                </Text>
                <ChevronRight size={13} color={colors.muted} />
              </View>
            </PressableScale>
            <View style={[styles.heroRow, styles.heroRowLast]}>
              <Text style={styles.heroRowLabel}>自启动 / 后台运行</Text>
              <Text style={[styles.heroRowValue, { color: colors.amber }]}>到系统设置里手动开启</Text>
            </View>
          </View>

          <View style={styles.warnBox}>
            <AlertTriangle size={13} color={missing.length > 0 ? colors.amber : colors.green} />
            <Text style={styles.warnText}>
              {missing.length > 0
                ? `还差 ${missing.length} 项没开：${missing.join('、')}。所有开关必须全部打开，实时动态才能正常使用。`
                : '通知权限、实时活动、后台提醒都已打开。还要到系统设置里手动允许本应用「自启动 / 后台运行」，否则划掉 App 后收不到提醒。'}
            </Text>
          </View>

          {!notificationsEnabled ? (
            <PressableScale
              onPress={() => void requestPermission()}
              style={styles.primaryBtn}
              scaleTo={0.97}
            >
              <BellRing size={14} color={colors.onAccent} />
              <Text style={styles.primaryBtnText}>开启通知权限</Text>
            </PressableScale>
          ) : null}
        </GlassSurface>

        <PaperSectionHeader title="总开关" note={settings.enabled ? '已开启' : '已关闭'} />
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.indigoSoft }]}>
              <BellRing size={15} color={colors.indigo} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowLabel}>启用实时动态</Text>
              <Text style={styles.rowSub}>关闭后三个场景都不再出现在系统里</Text>
            </View>
            <AnimatedSwitch
              value={settings.enabled}
              onValueChange={(value) => patch({ enabled: value })}
              accessibilityLabel="启用实时动态"
            />
          </View>
        </View>

        <PaperSectionHeader title="场景" note="点「试一下」立即预览" />
        <View style={styles.card}>
          {SCENES.map((scene, index) => {
            const Icon = scene.icon
            const active = settings.enabled && settings[scene.kind]
            return (
              <View
                key={scene.kind}
                style={[styles.scene, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}
              >
                <View style={styles.sceneTop}>
                  <View style={[styles.rowIcon, { backgroundColor: `${scene.tint}1F` }]}>
                    <Icon size={15} color={scene.tint} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowLabel}>{scene.label}</Text>
                    <Text style={styles.rowSub}>{scene.sub}</Text>
                  </View>
                  <AnimatedSwitch
                    value={settings[scene.kind]}
                    disabled={!settings.enabled}
                    onValueChange={(value) => patch({ [scene.kind]: value })}
                    accessibilityLabel={scene.label}
                  />
                </View>
                <PressableScale
                  onPress={() => void tryPreview(scene.kind)}
                  style={[styles.tryBtn, !active && styles.tryBtnDim]}
                  scaleTo={0.95}
                >
                  <Play size={11} color={colors.indigo} />
                  <Text style={styles.tryText}>试一下</Text>
                </PressableScale>
              </View>
            )
          })}
        </View>

        <PaperSectionHeader title="后台测试" note="点完把 App 划掉" />
        <View style={styles.card}>
          <PressableScale
            onPress={() => void runTestAlarm()}
            style={styles.switchRow}
            scaleTo={0.98}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.indigoSoft }]}>
              <Timer size={15} color={colors.indigo} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowLabel}>15 秒后提醒我</Text>
              <Text style={styles.rowSub}>点完就把 App 从后台划掉，到点应该弹一条通知</Text>
            </View>
            <ChevronRight size={14} color={colors.muted} />
          </PressableScale>
        </View>

        <Text style={styles.note}>
          {nativeReady
            ? supported
              ? 'Android 16 及以上会把进行中的事项显示成状态栏胶囊和锁屏卡片；更低版本自动显示为常驻通知。上课在开课前 30 分钟出现、下课后消失。'
              : '当前系统低于 Android 16，会显示为常驻通知；升级到 Android 16 后才会出现状态栏胶囊。'
            : '当前安装包不包含实时动态能力，需要重新构建安装后使用。'}
          {'\n'}应用在后台时每 15 秒刷新一次，不额外请求网络。
          {'\n'}OPPO / 一加 / 真我 的流体云需要在系统设置里给本应用打开「显示实时活动」（点上面「实时活动」那一行直达）；其他品牌不认这个开关，会显示成普通的常驻通知。
          {'\n'}关掉 App 后，上课前 30 分钟的提醒靠系统闹钟弹出（「后台提醒」）；另外请到系统设置里手动允许本应用「自启动 / 后台运行」（各家叫法不同：手机管家 → 自启动管理，或 应用信息 → 耗电管理）。
        </Text>
      </ScrollView>
    </View>
  )
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    back: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      boxShadow: '0px 5px 10px rgba(46,36,22,0.06)',
    },
    title: {
      color: colors.text,
      fontSize: 21,
      fontFamily: PAPER_SERIF_FONT,
      fontWeight: '800',
    },
    subtitle: {
      marginTop: 3,
      color: colors.muted,
      fontSize: 10.5,
      fontFamily: PAPER_SERIF_FONT,
    },
    hero: {
      marginHorizontal: 16,
      marginTop: 4,
      borderRadius: 22,
    },
    heroContent: {
      padding: 16,
    },
    heroKicker: {
      color: colors.muted,
      fontSize: 9.5,
      fontFamily: PAPER_LABEL_FONT,
      letterSpacing: 1.4,
    },
    heroTitle: {
      marginTop: 6,
      color: colors.text,
      fontSize: 18,
      lineHeight: 25,
      fontFamily: PAPER_SERIF_FONT,
      fontWeight: '700',
    },
    heroBody: {
      marginTop: 6,
      color: colors.muted,
      fontSize: 12,
      lineHeight: 19,
      fontFamily: PAPER_BODY_FONT,
    },
    heroRows: {
      marginTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    heroRowLast: { borderBottomWidth: 0, paddingBottom: 2 },
    heroRowLabel: {
      color: colors.muted,
      fontSize: 11.5,
      fontFamily: PAPER_BODY_FONT,
    },
    heroRowValueWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 1,
    },
    heroRowValue: {
      flexShrink: 1,
      textAlign: 'right',
      color: colors.text,
      fontSize: 11.5,
      fontFamily: PAPER_LABEL_FONT,
    },
    warnBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginTop: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.amber + '14',
    },
    warnText: {
      flex: 1,
      color: colors.text,
      fontSize: 10.5,
      lineHeight: 15,
      fontFamily: PAPER_BODY_FONT,
    },
    primaryBtn: {
      marginTop: 12,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 6,
      backgroundColor: colors.indigo,
    },
    primaryBtnText: {
      color: colors.onAccent,
      fontSize: 12.5,
      fontFamily: PAPER_LABEL_FONT,
    },
    card: {
      marginHorizontal: 16,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: colors.surface,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 13,
    },
    scene: {
      paddingVertical: 13,
      borderTopColor: colors.line,
    },
    sceneTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    rowIcon: {
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowLabel: {
      color: colors.text,
      fontSize: 13.5,
      fontFamily: PAPER_LABEL_FONT,
      fontWeight: '600',
    },
    rowSub: {
      marginTop: 2,
      color: colors.muted,
      fontSize: 10.5,
      lineHeight: 15,
      fontFamily: PAPER_BODY_FONT,
    },
    tryBtn: {
      alignSelf: 'flex-end',
      marginTop: 8,
      marginRight: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      height: 26,
      borderRadius: 999,
      backgroundColor: colors.indigoSoft,
    },
    tryBtnDim: { opacity: 0.55 },
    tryText: {
      color: colors.indigo,
      fontSize: 11,
      fontFamily: PAPER_LABEL_FONT,
    },
    note: {
      marginTop: 16,
      marginHorizontal: 26,
      textAlign: 'center',
      color: colors.subtle,
      fontSize: 10,
      fontFamily: PAPER_BODY_FONT,
      lineHeight: 17,
    },
  })
}

function useStyles() {
  const { colors } = useTheme()
  return useMemoStyles(colors)
}


function useMemoStyles(colors: ThemeColors) {
  return useMemo(() => createStyles(colors), [colors])
}