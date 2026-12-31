import AsyncStorage from '@react-native-async-storage/async-storage'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Library,
  Monitor,
  Search,
} from 'lucide-react-native'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appAlert } from '../../components/AppDialog'
import {
  Card,
  Chip,
  IconTile,
  ListRow,
  RoundButton,
  SectionHeader,
} from '../../components/CleanUI'
import { GlassSegmented, PaperPageHeader } from '../../components/PaperUI'
import { TabBlurTarget } from '../../components/TabBlurTarget'
import { PressableScale } from '../../components/PressableScale'
import { Sheet } from '../../components/ui'
import {
  buildHbeuAppUrl,
  DESKTOP_SERVICE_APPS,
  EHALL_SERVICE_APPS,
  EXTRA_SERVICE_APPS,
  HBEU_APPS_FALLBACK,
  toHbeuServiceApps,
  type ServiceApp,
} from '../../services/apps'
import { fetchHbeuApps, ONECARD_SSO_URL } from '../../services/hbeu'
import { EHALL_JW_SSO_URL } from '../../services/jwxt'
import { LIBRARY_APPS, readLibraryLogin } from '../../services/library'
import { useTheme } from '../../state/ThemeProvider'
import { useUtility } from '../../state/UtilityProvider'
import type { ThemeColors, ThemeMode } from '../../theme'
import { CLEAN_FONT, toneForIndex } from '../../theme/clean'

type ServiceTab = 'ehall' | 'library'

const FREQUENT_KEY = 'hgt.services.frequent.v1'
const MAX_FREQUENT = 8

const FREQUENT_IDS = [
  'ehall-jwgl',
  'ehall-card',
  'ehall-leave',
  'ehall-exam',
  'ehall-score',
  'ehall-holiday',
  'deepseek',
  'ehall-home',
]

function matchesQuery(app: ServiceApp, query: string) {
  const key = query.trim().toLowerCase()
  if (!key) return true
  return (
    app.name.toLowerCase().includes(key) ||
    app.desc.toLowerCase().includes(key) ||
    app.category.toLowerCase().includes(key)
  )
}

function openWeb(url: string, title: string, options?: { geo?: boolean }) {
  router.push({
    pathname: '/webview',
    params: { url, title, ...(options?.geo ? { geo: '1' } : {}) },
  })
}

function ServicesScreen() {
  const { colors, mode } = useTheme()
  const styles = useStyles(colors, mode)
  const insets = useSafeAreaInsets()
  const { hbeu, ehallLogged } = useUtility()
  const unifiedLogged = ehallLogged || Boolean(hbeu)
  const [tab, setTab] = useState<ServiceTab>('ehall')
  const [query, setQuery] = useState('')
  const [serviceApps, setServiceApps] = useState<ServiceApp[]>(() =>
    toHbeuServiceApps(HBEU_APPS_FALLBACK),
  )
  const [appsLoading, setAppsLoading] = useState(true)
  const [showHbeu, setShowHbeu] = useState(false)
  const [showDesktop, setShowDesktop] = useState(false)
  const [libraryLogged, setLibraryLogged] = useState(false)
  const [frequentIds, setFrequentIds] = useState<string[]>(FREQUENT_IDS)
  const [frequentSheetOpen, setFrequentSheetOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    void AsyncStorage.getItem(FREQUENT_KEY).then((raw) => {
      if (cancelled || !raw) return
      try {
        const parsed = JSON.parse(raw) as unknown
        if (!Array.isArray(parsed)) return
        const clean = parsed.filter(
          (id): id is string =>
            typeof id === 'string' && EHALL_SERVICE_APPS.some((app) => app.id === id),
        )
        if (clean.length) setFrequentIds(clean.slice(0, MAX_FREQUENT))
      } catch {
        /* 忽略损坏的常用顺序 */
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      let active = true
      const startTimer = setTimeout(() => {
        void readLibraryLogin().then((logged) => {
          if (active) setLibraryLogged(logged)
        })
      }, 250)
      return () => {
        active = false
        clearTimeout(startTimer)
      }
    }, []),
  )

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setAppsLoading(true)
      try {
        const items = await fetchHbeuApps(hbeu)
        if (cancelled) return
        const mapped = toHbeuServiceApps(items)
        setServiceApps(mapped.length ? mapped : toHbeuServiceApps(HBEU_APPS_FALLBACK))
      } catch {
        if (!cancelled) setServiceApps(toHbeuServiceApps(HBEU_APPS_FALLBACK))
      } finally {
        if (!cancelled) setAppsLoading(false)
      }
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [hbeu])

  const launch = (app: ServiceApp) => {
    if (app.category === '图书馆') {
      if (app.requiresLogin !== false && !libraryLogged) {
        appAlert(
          '需要登录图书馆',
          '图书馆应用需要先通过学校统一身份认证登录（账号密码与一卡通一致），登录一次后即可直接使用全部图书馆应用。',
          [
            { text: '取消', style: 'cancel' },
            { text: '去登录', onPress: () => router.push('/library-login') },
          ],
        )
        return
      }
      openWeb(app.url, app.name)
      return
    }
    if (app.requiresLogin && !unifiedLogged) {
      appAlert(
        '需要登录统一身份认证',
        '统一身份认证即办事大厅账号，登录一次后会自动带入办事大厅及各服务入口的登录态，请先完成登录。',
        [
          { text: '取消', style: 'cancel' },
          { text: '去登录', onPress: () => router.push('/hbeu-login') },
        ],
      )
      return
    }
    if (app.nativeRoute) {
      router.push(app.nativeRoute)
      return
    }
    if (app.id === 'ehall-exam' || app.id === 'ehall-score') {
      router.push({
        pathname: '/webview',
        params: {
          url: EHALL_JW_SSO_URL,
          jwxtTarget: app.url,
          title: app.name,
        },
      })
      return
    }
    if (app.source === 'hbeu') {
      const url = buildHbeuAppUrl(app, hbeu?.access_token)
      if (!url) {
        appAlert('暂不可用', '该服务暂未配置手机端入口，请稍后重试。')
        return
      }
      if (!hbeu?.access_token) {
        router.push({
          pathname: '/webview',
          params: {
            url: ONECARD_SSO_URL,
            title: app.name,
            closeOnToken: '1',
            afterTokenUrl: buildHbeuAppUrl(app, '__HGT_TOKEN__'),
            afterTokenTitle: app.name,
            ...(app.needsLocation ? { afterTokenGeo: '1' } : {}),
          },
        })
        return
      }
      openWeb(url, app.name, { geo: app.needsLocation })
      return
    }
    openWeb(app.url, app.name, { geo: app.needsLocation })
  }

  const filteredEhall = useMemo(
    () => EHALL_SERVICE_APPS.filter((app) => matchesQuery(app, query)),
    [query],
  )
  const filteredLibrary = useMemo(
    () => LIBRARY_APPS.filter((app) => matchesQuery(app, query)),
    [query],
  )
  const saveFrequent = useCallback((next: string[]) => {
    setFrequentIds(next)
    void AsyncStorage.setItem(FREQUENT_KEY, JSON.stringify(next)).catch(() => undefined)
  }, [])

  const frequentApps = useMemo(
    () =>
      frequentIds
        .map((id) => EHALL_SERVICE_APPS.find((app) => app.id === id))
        .filter((app): app is ServiceApp => Boolean(app)),
    [frequentIds],
  )
  const frequentExtraApps = useMemo(
    () => EHALL_SERVICE_APPS.filter((app) => !frequentIds.includes(app.id)),
    [frequentIds],
  )
  const moveFrequent = useCallback(
    (id: string, delta: number) => {
      const index = frequentIds.indexOf(id)
      const target = index + delta
      if (index < 0 || target < 0 || target >= frequentIds.length) return
      const next = [...frequentIds]
      ;[next[index], next[target]] = [next[target], next[index]]
      saveFrequent(next)
    },
    [frequentIds, saveFrequent],
  )
  const removeFrequent = useCallback(
    (id: string) => {
      if (frequentIds.length <= 1) return
      saveFrequent(frequentIds.filter((item) => item !== id))
    },
    [frequentIds, saveFrequent],
  )
  const addFrequent = useCallback(
    (id: string) => {
      if (frequentIds.includes(id) || frequentIds.length >= MAX_FREQUENT) return
      saveFrequent([...frequentIds, id])
    },
    [frequentIds, saveFrequent],
  )
  const resetFrequent = useCallback(() => {
    saveFrequent([...FREQUENT_IDS])
  }, [saveFrequent])
  const learningApps = useMemo(
    () => filteredEhall.filter((app) => app.category === '学习'),
    [filteredEhall],
  )
  const lifeApps = useMemo(
    () => filteredEhall.filter((app) => app.category === '生活'),
    [filteredEhall],
  )
  const serviceGroupApps = useMemo(
    () => filteredEhall.filter((app) => app.category === '办事'),
    [filteredEhall],
  )
  const totalServices =
    EHALL_SERVICE_APPS.length + LIBRARY_APPS.length + EXTRA_SERVICE_APPS.length

  const renderDirectoryRows = (apps: ServiceApp[]) => {
    if (!apps.length) {
      return (
        <View style={styles.emptyBox}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>没有匹配的服务</Text>
        </View>
      )
    }
    return apps.map((app, index) => {
      const needsLogin =
        app.requiresLogin && (app.category === '图书馆' ? !libraryLogged : !unifiedLogged)
      return (
        <ListRow
          key={app.id}
          icon={app.icon}
          tone={toneForIndex(index)}
          title={app.name}
          subtitle={app.desc}
          right={needsLogin ? <Chip label="需登录" tone="act" /> : undefined}
          showChevron={!needsLogin}
          last={index === apps.length - 1}
          onPress={() => launch(app)}
        />
      )
    })
  }

  return (
    <View style={styles.root}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 104 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.content, { paddingTop: insets.top + 6 }]}>
          <PaperPageHeader
            micro={`校园黄页 · ${totalServices} 项`}
            title="服务"
            right={<RoundButton icon={Bookmark} />}
          />

          <View style={[styles.searchCard, { backgroundColor: colors.surface }]}>
            <Search size={18} color={colors.subtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索教务、图书馆、一卡通…"
              placeholderTextColor={colors.subtle}
              style={[styles.searchInput, { color: colors.text }]}
              returnKeyType="search"
            />
            {query ? (
              <PressableScale scaleTo={0.9} onPress={() => setQuery('')} hitSlop={8}>
                <Text style={[styles.clearText, { color: colors.indigo }]}>清除</Text>
              </PressableScale>
            ) : null}
          </View>

          <GlassSegmented
            options={[
              { value: 'ehall', label: '办事大厅' },
              { value: 'library', label: '图书馆' },
            ]}
            value={tab}
            onChange={setTab}
            style={styles.segment}
          />

          {tab === 'ehall' ? (
            <>
              <SectionHeader title="常用" note="编辑" onPress={() => setFrequentSheetOpen(true)} />
              <Card style={styles.freqCard}>
                <View style={styles.freqGrid}>
                  {frequentApps.map((app, index) => (
                    <PressableScale
                      key={app.id}
                      onPress={() => launch(app)}
                      onLongPress={() => setFrequentSheetOpen(true)}
                      delayLongPress={320}
                      scaleTo={0.93}
                      style={styles.freqItem}
                    >
                      <IconTile
                        icon={app.icon}
                        tone={toneForIndex(index)}
                        size={44}
                        iconSize={20}
                      />
                      <Text style={[styles.freqLabel, { color: colors.text }]} numberOfLines={1}>
                        {app.name}
                      </Text>
                    </PressableScale>
                  ))}
                </View>
              </Card>

              {query ? (
                <>
                  <SectionHeader title="搜索结果" note={`${filteredEhall.length} 项`} noteMuted />
                  <Card style={styles.listCard}>{renderDirectoryRows(filteredEhall)}</Card>
                </>
              ) : (
                <>
                  <SectionHeader title="学习与教务" note={`${learningApps.length} 项`} noteMuted />
                  <Card style={styles.listCard}>{renderDirectoryRows(learningApps)}</Card>
                  <SectionHeader title="校园生活" note={`${lifeApps.length} 项`} noteMuted />
                  <Card style={styles.listCard}>{renderDirectoryRows(lifeApps)}</Card>
                  <SectionHeader title="办事与信息" note={`${serviceGroupApps.length} 项`} noteMuted />
                  <Card style={styles.listCard}>{renderDirectoryRows(serviceGroupApps)}</Card>
                </>
              )}

              <SectionHeader title="更多校内服务" note={`${EXTRA_SERVICE_APPS.length} 项`} noteMuted />
              <Card style={styles.listCard}>{renderDirectoryRows(EXTRA_SERVICE_APPS)}</Card>

              <SectionHeader title="一卡通校园服务" note={`${serviceApps.length} 项`} noteMuted />
              <Card style={styles.listCard}>
                <PressableScale
                  scaleTo={0.99}
                  onPress={() => setShowHbeu((value) => !value)}
                  style={[
                    styles.collapseRow,
                    !showHbeu && { borderBottomWidth: 0 },
                    { borderBottomColor: colors.line },
                  ]}
                >
                  <IconTile icon={LayoutGrid} tone="neutral" size={38} iconSize={18} />
                  <View style={styles.collapseMain}>
                    <Text style={[styles.collapseTitle, { color: colors.text }]}>卡包 · 账单 · 日程</Text>
                    <Text style={[styles.collapseSub, { color: colors.muted }]}>
                      动态读取学校一卡通服务
                    </Text>
                  </View>
                  {appsLoading ? (
                    <ActivityIndicator size="small" color={colors.indigo} />
                  ) : (
                    <ChevronDown
                      size={18}
                      color={colors.subtle}
                      style={{ transform: [{ rotate: showHbeu ? '180deg' : '0deg' }] }}
                    />
                  )}
                </PressableScale>
                {showHbeu ? (
                  <Animated.View entering={FadeIn.duration(170)} exiting={FadeOut.duration(120)}>
                    {serviceApps.length ? (
                      renderDirectoryRows(serviceApps)
                    ) : (
                      <View style={styles.emptyBox}>
                        <Text style={[styles.emptyText, { color: colors.muted }]}>
                          {appsLoading ? '正在读取一卡通校园服务…' : '暂无一卡通校园服务'}
                        </Text>
                      </View>
                    )}
                  </Animated.View>
                ) : null}
              </Card>

              <SectionHeader title="电脑版网站" note={`${DESKTOP_SERVICE_APPS.length} 项`} noteMuted />
              <Card style={styles.listCard}>
                <PressableScale
                  scaleTo={0.99}
                  onPress={() => setShowDesktop((value) => !value)}
                  style={[
                    styles.collapseRow,
                    !showDesktop && { borderBottomWidth: 0 },
                    { borderBottomColor: colors.line },
                  ]}
                >
                  <IconTile icon={Monitor} tone="neutral" size={38} iconSize={18} />
                  <View style={styles.collapseMain}>
                    <Text style={[styles.collapseTitle, { color: colors.text }]}>其他校内网站</Text>
                    <Text style={[styles.collapseSub, { color: colors.muted }]}>手机显示可能不完整</Text>
                  </View>
                  <ChevronDown
                    size={18}
                    color={colors.subtle}
                    style={{ transform: [{ rotate: showDesktop ? '180deg' : '0deg' }] }}
                  />
                </PressableScale>
                {showDesktop ? (
                  <Animated.View entering={FadeIn.duration(170)} exiting={FadeOut.duration(120)}>
                    {renderDirectoryRows(DESKTOP_SERVICE_APPS)}
                  </Animated.View>
                ) : null}
              </Card>
            </>
          ) : (
            <>
              {!libraryLogged ? (
                <Card style={[styles.listCard, styles.libraryCard]}>
                  <ListRow
                    icon={Library}
                    tone="blue"
                    title="登录图书馆"
                    subtitle="统一身份认证登录一次，即可使用全部图书馆应用"
                    right={<Chip label="去登录" tone="act" />}
                    last
                    onPress={() => router.push('/library-login')}
                  />
                </Card>
              ) : null}
              <SectionHeader
                title="图书馆 · 全部应用"
                note={`${filteredLibrary.length} 项`}
                noteMuted
                style={styles.librarySection}
              />
              <Card style={styles.listCard}>{renderDirectoryRows(filteredLibrary)}</Card>
            </>
          )}
        </View>
      </ScrollView>

      <Sheet
        visible={frequentSheetOpen}
        onClose={() => setFrequentSheetOpen(false)}
        title="调整常用服务"
        subtitle={`最多 ${MAX_FREQUENT} 个 · 用上下按钮调整顺序`}
      >
        {frequentApps.map((app, index) => (
          <View key={app.id} style={[styles.freqRow, { borderBottomColor: colors.line }]}>
            <IconTile icon={app.icon} tone={toneForIndex(index)} size={38} iconSize={17} />
            <Text style={[styles.freqRowName, { color: colors.text }]} numberOfLines={1}>
              {app.name}
            </Text>
            <PressableScale
              onPress={() => moveFrequent(app.id, -1)}
              disabled={index === 0}
              style={styles.freqBtn}
              accessibilityLabel="上移"
            >
              <ChevronUp size={17} color={index === 0 ? colors.subtle : colors.indigo} />
            </PressableScale>
            <PressableScale
              onPress={() => moveFrequent(app.id, 1)}
              disabled={index === frequentApps.length - 1}
              style={styles.freqBtn}
              accessibilityLabel="下移"
            >
              <ChevronDown
                size={17}
                color={index === frequentApps.length - 1 ? colors.subtle : colors.indigo}
              />
            </PressableScale>
            <PressableScale
              onPress={() => removeFrequent(app.id)}
              disabled={frequentApps.length <= 1}
              style={styles.freqRemove}
            >
              <Text
                style={[
                  styles.freqRemoveText,
                  { color: colors.muted, opacity: frequentApps.length <= 1 ? 0.4 : 1 },
                ]}
              >
                移除
              </Text>
            </PressableScale>
          </View>
        ))}

        {frequentExtraApps.length ? (
          <>
            <Text style={[styles.freqSubTitle, { color: colors.muted }]}>添加常用</Text>
            {frequentExtraApps.map((app, index) => {
              const full = frequentIds.length >= MAX_FREQUENT
              return (
                <PressableScale
                  key={app.id}
                  onPress={() => addFrequent(app.id)}
                  disabled={full}
                  scaleTo={0.98}
                  style={[
                    styles.freqRow,
                    { borderBottomColor: colors.line, opacity: full ? 0.45 : 1 },
                  ]}
                >
                  <IconTile icon={app.icon} tone={toneForIndex(index)} size={38} iconSize={17} />
                  <Text style={[styles.freqRowName, { color: colors.text }]} numberOfLines={1}>
                    {app.name}
                  </Text>
                  <Text style={[styles.freqAddText, { color: colors.indigo }]}>添加</Text>
                </PressableScale>
              )
            })}
          </>
        ) : null}

        <PressableScale onPress={resetFrequent} style={styles.freqReset}>
          <Text style={[styles.freqResetText, { color: colors.muted }]}>恢复默认</Text>
        </PressableScale>
      </Sheet>
    </View>
  )
}

function createStyles(colors: ThemeColors, mode: ThemeMode) {
  return StyleSheet.create({
    root: { flex: 1 },
    content: { paddingHorizontal: 16 },
    searchCard: {
      marginTop: 14,
      height: 46,
      borderRadius: 16,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      boxShadow:
        mode === 'dark'
          ? '0px 8px 22px rgba(0,0,0,0.32)'
          : '0px 6px 20px rgba(23,43,77,0.07)',
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      padding: 0,
      fontFamily: CLEAN_FONT.body,
      fontSize: 14.5,
      fontWeight: '500',
    },
    clearText: { fontFamily: CLEAN_FONT.medium, fontSize: 13, fontWeight: '600' },
    segment: { marginTop: 12 },
    freqCard: { paddingTop: 14, paddingBottom: 8, paddingHorizontal: 8 },
    freqGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
    freqItem: { width: '25%', alignItems: 'center', gap: 6, paddingVertical: 2 },
    freqLabel: {
      maxWidth: 80,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
      textAlign: 'center',
    },
    listCard: { paddingHorizontal: 14, paddingVertical: 4 },
    libraryCard: { marginTop: 16 },
    librarySection: { marginTop: 4 },
    collapseRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    collapseMain: { flex: 1, minWidth: 0 },
    collapseTitle: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
    },
    collapseSub: {
      marginTop: 1,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12.5,
      lineHeight: 17,
    },
    emptyBox: { paddingVertical: 22, alignItems: 'center' },
    emptyText: { fontFamily: CLEAN_FONT.body, fontSize: 13 },
    freqRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    freqRowName: {
      flex: 1,
      minWidth: 0,
      fontFamily: CLEAN_FONT.medium,
      fontSize: 15,
      fontWeight: '600',
    },
    freqBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    freqRemove: { paddingHorizontal: 6, paddingVertical: 6 },
    freqRemoveText: { fontFamily: CLEAN_FONT.medium, fontSize: 13, fontWeight: '600' },
    freqSubTitle: {
      marginTop: 16,
      marginBottom: 4,
      fontFamily: CLEAN_FONT.medium,
      fontSize: 13,
      fontWeight: '600',
    },
    freqAddText: { fontFamily: CLEAN_FONT.medium, fontSize: 13, fontWeight: '700' },
    freqReset: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
    freqResetText: { fontFamily: CLEAN_FONT.medium, fontSize: 13.5, fontWeight: '600' },
  })
}

function useStyles(colors: ThemeColors, mode: ThemeMode) {
  return useMemo(() => createStyles(colors, mode), [colors, mode])
}

const ServicesScreenMemo = memo(ServicesScreen)

export default function ServicesTabScreen() {
  return (
    <TabBlurTarget name="services">
      <ServicesScreenMemo />
    </TabBlurTarget>
  )
}
