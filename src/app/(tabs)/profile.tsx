import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker'
import * as Clipboard from 'expo-clipboard'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import {
  BellRing,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock3,
  CreditCard,
  Download,
  Droplets,
  FileText,
  FolderGit2,
  GraduationCap,
  HeartHandshake,
  Info,
  Library,
  LogOut,
  Mail,
  Megaphone,
  Repeat2,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  Sun,
  Trash2,
  WashingMachine,
  Zap,
  type LucideIcon,
} from 'lucide-react-native'
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appAlert } from '../../components/AppDialog'
import { Card, Chip, IconTile, ListRow, RoundButton } from '../../components/CleanUI'
import { TabBlurTarget } from '../../components/TabBlurTarget'
import { PressableScale } from '../../components/PressableScale'
import { Sheet } from '../../components/ui'
import { AnimatedSwitch } from '../../components/AnimatedSwitch'
import { useApp } from '../../state/AppProvider'
import { useCharge } from '../../state/ChargeProvider'
import { useLaundry } from '../../state/LaundryProvider'
import { useTheme } from '../../state/ThemeProvider'
import { useUtility } from '../../state/UtilityProvider'
import { currentAppVersion, IS_TEST_BUILD, type UpdateManifest } from '../../services/update'
import { hostOfUrl, jwxtDisplayName } from '../../services/jwxt'
import { readLibraryLogin, saveLibraryLogin } from '../../services/library'
import { clearAppCache, getAppCacheSize } from '../../services/cache'
import { requestWebViewCacheClear } from '../../services/webviewCache'
import { fetchDonationConfig, defaultDonationConfig, type DonationConfig } from '../../services/donation'
import {
  isAdminUnlocked,
  readGithubToken,
  verifyGithubAdminAccess,
} from '../../services/announcement'
import { isoDate, parseISODate, weekNumberFor } from '../../utils/date'
import { isActive } from '../../utils/course'
import { totalPeriods } from '../../utils/schedule'
import { splitUpdateNotes } from '../../utils/updateNotes'
import { APP_NAME, PROJECT_URL } from '../../config'
import { LOGIN_SKIPPED_KEY } from '../../services/storage'
import type { ThemeColors, ThemeMode } from '../../theme'
import { CLEAN_FONT, type CleanTone } from '../../theme/clean'

function formatTime(timestamp: number | null): string {
  if (!timestamp) return '尚未同步'
  const date = new Date(timestamp)
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(
    date.getHours(),
  ).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function formatSize(bytes: number): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function maskPhone(phone?: string): string {
  if (!phone) return ''
  return phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : phone
}

function GroupTitle({ title, note }: { title: string; note?: string }) {
  const { colors } = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 16,
        marginBottom: 8,
        marginHorizontal: 4,
      }}
    >
      <Text style={{ fontFamily: CLEAN_FONT.medium, fontSize: 13, fontWeight: '600', color: colors.muted }}>
        {title}
      </Text>
      {note ? (
        <Text style={{ fontFamily: CLEAN_FONT.body, fontSize: 12, fontWeight: '500', color: colors.subtle }}>
          {note}
        </Text>
      ) : null}
    </View>
  )
}

function ProfileScreen() {
  const {
    student,
    courses,
    schedule,
    semesterStart,
    semester,
    jwxtUrl,
    lastSyncAt,
    autoSync,
    setAutoSync,
    logout,
    setSemesterStart,
    update,
    ehallSyncing,
    ehallSyncError,
    syncEhallTimetable,
  } = useApp()
  const {
    qzhq,
    life798,
    hbeu,
    ehallLogged,
    card,
    logoutQzhq,
    logoutLife798,
    logoutHbeu,
    logoutEhall,
    setProvider: setUtilityProvider,
  } = useUtility()
  const {
    ujingSession,
    shSession,
    ujingLogout,
    shLogout,
    setProvider: setLaundryProvider,
  } = useLaundry()
  const {
    token: chargeToken,
    balance: chargeBalance,
    userInfo: chargeUser,
    logout: logoutCharge,
  } = useCharge()
  const { colors, mode, modeSetting, accentId, accentOptions } = useTheme()
  const styles = useStyles(colors, mode)
  const insets = useSafeAreaInsets()
  const [showPicker, setShowPicker] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [libraryLogged, setLibraryLogged] = useState(false)
  const [cacheSize, setCacheSize] = useState<number | null>(null)
  const [clearingCache, setClearingCache] = useState(false)
  const [accountSheet, setAccountSheet] = useState<'hotwater' | 'laundry' | null>(null)
  const [legalOpen, setLegalOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [donation, setDonation] = useState<DonationConfig>(() => defaultDonationConfig())
  const [adminLogin, setAdminLogin] = useState<string | null>(null)
  const version = currentAppVersion()
  // 隐藏手势：连点版本号 8 次后再长按 5 秒进入公告发布后台（管理员用）
  const versionTapRef = useRef(0)
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const adminReadyRef = useRef(false)
  const adminLongPressedRef = useRef(false)

  useEffect(() => {
    return () => {
      if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current)
    }
  }, [])

  const handleVersionTap = useCallback(() => {
    if (adminReadyRef.current) {
      adminReadyRef.current = false
      versionTapRef.current = 0
      return
    }
    if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current)
    versionTapRef.current += 1
    if (versionTapRef.current >= 8) {
      versionTapRef.current = 0
      adminReadyRef.current = true
      adminLongPressedRef.current = false
      return
    }
    versionTapTimerRef.current = setTimeout(() => {
      versionTapRef.current = 0
    }, 1800)
  }, [])

  const handleVersionLongPress = useCallback(() => {
    if (!adminReadyRef.current) return
    adminReadyRef.current = false
    adminLongPressedRef.current = true
    versionTapRef.current = 0
    router.push('/announcement-admin')
  }, [])

  useFocusEffect(
    useCallback(() => {
      let active = true
      const startTimer = setTimeout(() => {
        void readLibraryLogin().then((logged) => {
          if (active) setLibraryLogged(logged)
        })
        void fetchDonationConfig().then((config) => {
          if (active) setDonation(config)
        })
        if (active) setCacheSize(getAppCacheSize())
        // 只有「验证过管理员密码 + 绑定有写权限的 GitHub 令牌」才在版本号下面显示公告后台入口
        void (async () => {
          try {
            const unlocked = await isAdminUnlocked()
            if (!unlocked) {
              if (active) setAdminLogin(null)
              return
            }
            const token = await readGithubToken()
            if (!token.trim()) {
              if (active) setAdminLogin(null)
              return
            }
            const access = await verifyGithubAdminAccess(token)
            if (active) setAdminLogin(access.login)
          } catch {
            if (active) setAdminLogin(null)
          }
        })()
      }, 250)
      return () => {
        active = false
        clearTimeout(startTimer)
      }
    }, []),
  )

  const currentWeek = Math.max(1, weekNumberFor(new Date(), semesterStart, schedule.weekStart))
  const periodsPerDay = totalPeriods(schedule)
  const weeklyCourses = courses.filter((course) =>
    course.sessions.some(
      (session) => session.start <= periodsPerDay && isActive(session.weeks, currentWeek),
    ),
  ).length

  const latest: UpdateManifest | null = update.info?.latest ?? null
  const available = Boolean(update.info?.available && latest)
  const updateNotes = latest ? splitUpdateNotes(latest.notes) : []

  const onDateChange = (event: DateTimePickerEvent, date?: Date) => {
    setShowPicker(false)
    if (event.type === 'set' && date) setSemesterStart(isoDate(date))
  }

  const manageHbeu = () => {
    if (!hbeu && !ehallLogged) {
      router.push('/hbeu-login')
      return
    }
    const detail = hbeu
      ? `统一身份认证（办事大厅）：已登录\n一卡通校园服务：${hbeu.name || '同学'}（${hbeu.sno || '--'}）`
      : '统一身份认证（办事大厅）：已登录\n一卡通校园服务：尚未同步登录态'
    appAlert('一卡通校园服务 · 统一身份认证', detail, [
      { text: '取消', style: 'cancel' },
      {
        text: hbeu ? '重新登录一卡通' : '登录一卡通',
        onPress: () => router.push({ pathname: '/hbeu-login', params: { next: 'onecard' } }),
      },
      {
        text: '退出登录',
        style: 'destructive',
        onPress: () => {
          void Promise.all([logoutHbeu(), logoutEhall()])
        },
      },
    ])
  }

  const manageCharge = () => {
    if (!chargeToken) {
      router.push({ pathname: '/(tabs)/life', params: { segment: 'charge' } })
      return
    }
    appAlert(
      '电动车充电',
      `已登录：${chargeUser?.nickname || '湖工后勤生活服务'}\n钱包余额 ¥${Number(chargeBalance || 0).toFixed(2)}`,
      [
        { text: '取消', style: 'cancel' },
        { text: '去充电页', onPress: () => router.push({ pathname: '/(tabs)/life', params: { segment: 'charge' } }) },
        {
          text: '退出登录',
          style: 'destructive',
          onPress: () => {
            void logoutCharge()
          },
        },
      ],
    )
  }

  const manageLibrary = () => {
    if (!libraryLogged) {
      router.push('/library-login')
      return
    }
    appAlert(
      '图书馆账号',
      '图书馆统一认证已登录，可直接使用电子证、借阅、检索、座位预约等应用。',
      [
        { text: '取消', style: 'cancel' },
        { text: '重新登录', onPress: () => router.push('/library-login') },
        {
          text: '退出登录',
          style: 'destructive',
          onPress: () => {
            void saveLibraryLogin(false).then(() => setLibraryLogged(false))
          },
        },
      ],
    )
  }

  const confirmLogout = () => {
    appAlert(
      '清除所有登录信息',
      '将清除本机保存的课表、设置以及一卡通校园服务、趣智、充电、图书馆的登录态和绑定设备。之后可在各功能页按需重新登录。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '清除',
          style: 'destructive',
          onPress: () => {
            void Promise.all([
              logout(),
              logoutQzhq(),
              logoutLife798(),
              ujingLogout(),
              shLogout(),
              logoutHbeu(),
              logoutEhall(),
              logoutCharge(),
              saveLibraryLogin(false),
            ]).then(async () => {
              // 清除登录信息后回到今日页（tabs 内），并清掉“跳过登录”标记，下次冷启动会重新引导
              await AsyncStorage.removeItem(LOGIN_SKIPPED_KEY).catch(() => undefined)
              router.replace('/(tabs)/today')
            })
          },
        },
      ],
    )
  }

  const install = () => {
    if (!latest) return
    void update.downloadAndInstall(latest).catch(() => undefined)
  }

  const clearCache = () => {
    if (clearingCache) return
    setClearingCache(true)
    try {
      const freed = clearAppCache()
      void requestWebViewCacheClear()
      const remaining = getAppCacheSize()
      setCacheSize(remaining)
      appAlert(
        '缓存已清理',
        freed > 0
          ? `已释放 ${formatSize(freed)} 空间${remaining > 0 ? `，当前缓存 ${formatSize(remaining)}` : ''}。网页缓存会在下次打开网页时同步清理。`
          : '当前没有可清理的缓存文件。网页缓存会在下次打开网页时自动清理。',
      )
    } catch {
      appAlert('清理失败', '请稍后重试。')
    } finally {
      setClearingCache(false)
    }
  }

  const hotwaterLogged = Boolean(qzhq || life798)
  const laundryLogged = Boolean(ujingSession || shSession)
  const accountCount =
    (hbeu || ehallLogged ? 1 : 0) +
    (chargeToken ? 1 : 0) +
    (hotwaterLogged ? 1 : 0) +
    (laundryLogged ? 1 : 0) +
    (libraryLogged ? 1 : 0)

  const activeAccent = accentOptions.find((item) => item.id === accentId) ?? accentOptions[0]
  const modeText = modeSetting === 'system' ? '跟随系统' : mode === 'dark' ? '深色' : '浅色'
  const themeLabel = `${modeText} · ${activeAccent?.name ?? '湖蓝'}`

  const infoRows: [string, string][] = [
    ['姓名', student?.name || '未同步'],
    ['学号', student?.studentId || '未同步'],
    ...(student?.college ? [['学院', student.college] as [string, string]] : []),
    ...(student?.major ? [['专业', student.major] as [string, string]] : []),
    ...(student?.className ? [['班级', student.className] as [string, string]] : []),
    ...(student?.grade ? [['年级', student.grade] as [string, string]] : []),
    ['学期', `${semester} · 第 ${currentWeek} 周`],
    ['课程', `${courses.length} 门 · 本周 ${weeklyCourses} 节`],
    ['课表同步', formatTime(lastSyncAt)],
  ]

  const accounts: {
    key: string
    icon: LucideIcon
    label: string
    sub: string
    status: string
    logged: boolean
    tone: CleanTone
    onPress: () => void
  }[] = [
    {
      key: 'card',
      icon: CreditCard,
      label: '一卡通',
      sub: hbeu
        ? card
          ? `余额 ¥${card.balance.toFixed(2)}`
          : `已登录 · ${hbeu.name || '同学'}`
        : ehallLogged
          ? '办事大厅已登录'
          : '余额 · 账单 · 电费',
      status: hbeu || ehallLogged ? '管理' : '登录',
      logged: Boolean(hbeu || ehallLogged),
      tone: 'blue',
      onPress: manageHbeu,
    },
    {
      key: 'charge',
      icon: Zap,
      label: '电动车充电',
      sub: chargeToken
        ? `余额 ¥${Number(chargeBalance || 0).toFixed(2)}`
        : '扫码充电 · 记录',
      status: chargeToken ? '管理' : '登录',
      logged: Boolean(chargeToken),
      tone: 'green',
      onPress: manageCharge,
    },
    {
      key: 'hotwater',
      icon: Droplets,
      label: '宿舍热水',
      sub: `趣智${qzhq ? '已登录' : '未登录'} · 慧生活798${life798 ? '已登录' : '未登录'}`,
      status: hotwaterLogged ? '管理' : '登录',
      logged: hotwaterLogged,
      tone: 'blue',
      onPress: () => setAccountSheet('hotwater'),
    },
    {
      key: 'laundry',
      icon: WashingMachine,
      label: '洗衣',
      sub: `U净${ujingSession ? '已登录' : '未登录'} · 社慧通${shSession ? '已登录' : '未登录'}`,
      status: laundryLogged ? '管理' : '登录',
      logged: laundryLogged,
      tone: 'violet',
      onPress: () => setAccountSheet('laundry'),
    },
    {
      key: 'library',
      icon: Library,
      label: '图书馆',
      sub: libraryLogged ? '已登录 · 12 个应用' : '电子证 · 借阅 · 预约',
      status: libraryLogged ? '管理' : '登录',
      logged: libraryLogged,
      tone: 'teal',
      onPress: manageLibrary,
    },
  ]

  const legalRows: {
    key: string
    doc: string
    icon: LucideIcon
    tone: CleanTone
    label: string
    sub: string
  }[] = [
    {
      key: 'legal-terms',
      doc: 'terms',
      icon: FileText,
      tone: 'blue',
      label: '用户协议',
      sub: '服务规则与使用约定',
    },
    {
      key: 'legal-privacy',
      doc: 'privacy',
      icon: ShieldCheck,
      tone: 'green',
      label: '隐私政策',
      sub: '信息收集 · 本地存储 · 权限说明',
    },
    {
      key: 'legal-disclaimer',
      doc: 'disclaimer',
      icon: ShieldAlert,
      tone: 'amber',
      label: '风险告知与免责声明',
      sub: '第三方服务 · 交易与设备控制风险',
    },
  ]

  const syncSub = ehallSyncing
    ? '正在同步课表…'
    : ehallLogged
      ? ehallSyncError || `${hostOfUrl(jwxtUrl)} · 上次同步 ${formatTime(lastSyncAt)}`
      : '登录办事大厅后自动同步课表'

  const versionStatus = update.checking
    ? '正在检查更新…'
    : available && latest
      ? `发现新版本 v${latest.versionName}`
      : update.error
        ? '暂时无法检查更新'
        : IS_TEST_BUILD
          ? '已是最新测试版'
          : '已是最新版本'

  const cacheSub =
    cacheSize == null
      ? '每半个月自动清理安装包、网页与临时缓存'
      : cacheSize > 0
        ? `当前缓存 ${formatSize(cacheSize)} · 每半个月自动清理`
        : '暂无缓存 · 每半个月自动清理'

  const openProject = () => {
    setAboutOpen(false)
    void Linking.openURL(PROJECT_URL).catch(() => {
      appAlert('无法打开链接', '请检查网络后重试，或手动访问 GitHub 搜索 Hiroshi2233/hugongtong。')
    })
  }

  const openDonation = () => {
    if (!donation.url) {
      appAlert('暂未配置链接', '管理员尚未配置捐助链接。')
      return
    }
    void Linking.openURL(donation.url).catch(() => {
      appAlert('无法打开链接', '请检查网络后重试。')
    })
  }

  return (
    <View style={styles.root}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 112 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.content, { paddingTop: insets.top + 6 }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.pageTitle, { color: colors.text }]}>我的</Text>
            <RoundButton
              icon={Sun}
              onPress={() => router.push('/appearance')}
              label="外观与主题"
            />
          </View>

          <Card style={styles.profileCard}>
            <PressableScale
              scaleTo={0.99}
              onPress={() => setInfoOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel="个人基础信息"
              style={styles.profileRow}
            >
              <LinearGradient
                colors={[colors.hero[0], colors.hero[1]]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.avatar}
              >
                <Text style={[styles.avatarText, { color: colors.onAccent }]}>
                  {(student?.name ?? '湖').slice(0, 1)}
                </Text>
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                  {student?.name ?? '湖工访客'}
                </Text>
                <Text style={[styles.profileSub, { color: colors.muted }]} numberOfLines={1}>
                  {student
                    ? [student.studentId, student.college].filter(Boolean).join(' · ')
                    : '登录后同步课表与生活服务'}
                </Text>
              </View>
              {infoOpen ? (
                <ChevronUp size={18} color={colors.subtle} />
              ) : (
                <ChevronDown size={18} color={colors.subtle} />
              )}
            </PressableScale>
            {infoOpen ? (
              <Animated.View
                entering={FadeIn.duration(160)}
                exiting={FadeOut.duration(120)}
                style={[styles.infoWrap, { borderTopColor: colors.line }]}
              >
                {infoRows.map(([label, value], index, rows) => (
                  <View
                    key={label}
                    style={[
                      styles.infoRow,
                      index === rows.length - 1 && { borderBottomWidth: 0 },
                      { borderBottomColor: colors.line },
                    ]}
                  >
                    <Text style={[styles.infoLabel, { color: colors.muted }]}>{label}</Text>
                    <Text style={[styles.infoValue, { color: colors.text }]} numberOfLines={1}>
                      {value}
                    </Text>
                  </View>
                ))}
              </Animated.View>
            ) : null}
          </Card>

          <GroupTitle title="账号与绑定" note={`${accountCount}/5 已连接`} />
          <Card style={styles.listCard}>
            {accounts.map((item, index) => (
              <ListRow
                key={item.key}
                icon={item.icon}
                tone={item.tone}
                title={item.label}
                subtitle={item.sub}
                right={<Chip label={item.status} tone={item.logged ? 'ok' : 'act'} />}
                last={index === accounts.length - 1}
                onPress={item.onPress}
              />
            ))}
          </Card>

          <GroupTitle title="课表与同步" />
          <Card style={styles.listCard}>
            <ListRow
              icon={CalendarDays}
              tone="blue"
              title="学期开始日期"
              subtitle={semester}
              right={
                <Text style={[styles.rowValue, { color: colors.muted }]} numberOfLines={1}>
                  {`${parseISODate(semesterStart).getMonth() + 1}月${parseISODate(semesterStart).getDate()}日`}
                </Text>
              }
              showChevron
              onPress={() => setShowPicker(true)}
            />
            <ListRow
              icon={Clock3}
              tone="amber"
              title="作息时间"
              right={
                <Text style={[styles.rowValue, { color: colors.muted }]}>
                  {`上午 ${schedule.morningStart}`}
                </Text>
              }
              showChevron
              onPress={() => router.push('/schedule')}
            />
            <ListRow
              icon={GraduationCap}
              tone="blue"
              title={ehallLogged ? '教务系统' : jwxtDisplayName(jwxtUrl)}
              subtitle={syncSub}
              right={
                <PressableScale
                  onPress={() => {
                    if (!ehallLogged) {
                      router.push('/hbeu-login')
                      return
                    }
                    if (!ehallSyncing) syncEhallTimetable()
                  }}
                  style={[styles.smallBtn, { backgroundColor: colors.indigoSoft }]}
                >
                  <Text style={[styles.smallBtnText, { color: colors.indigo }]}>
                    {ehallSyncing ? '同步中' : ehallLogged ? '同步' : '去登录'}
                  </Text>
                </PressableScale>
              }
            />
            <ListRow
              icon={Repeat2}
              tone="green"
              title="自动同步课表"
              subtitle="启动时通过办事大厅登录态自动更新"
              right={
                <AnimatedSwitch
                  value={autoSync}
                  onValueChange={setAutoSync}
                  accessibilityLabel="自动同步课表"
                />
              }
            />
            <ListRow
              icon={BellRing}
              tone="violet"
              title="实时动态"
              subtitle="状态栏与锁屏显示上课、热水、洗衣的剩余时间"
              showChevron
              last
              onPress={() => router.push('/live-updates')}
            />
          </Card>

          <GroupTitle title="设置与关于" />
          <Card style={styles.listCard}>
            <ListRow
              icon={Sun}
              tone="blue"
              title="外观与主题"
              right={<Text style={[styles.rowValue, { color: colors.muted }]}>{themeLabel}</Text>}
              showChevron
              onPress={() => router.push('/appearance')}
            />
            <ListRow
              icon={ShieldCheck}
              tone="violet"
              title="协议与隐私"
              subtitle="用户协议 · 隐私政策 · 免责声明"
              showChevron
              onPress={() => setLegalOpen(true)}
            />
            <ListRow
              icon={Info}
              tone="green"
              title="关于与更新"
              right={
                <Text style={[styles.rowValue, { color: colors.muted }]}>v{version.name}</Text>
              }
              showChevron
              onPress={() => setAboutOpen(true)}
            />
            <ListRow
              icon={LogOut}
              tone="red"
              title="清除所有登录信息"
              titleColor={colors.red}
              subtitle="清除本机保存的登录态、课表与绑定设备"
              showChevron
              last
              onPress={confirmLogout}
            />
          </Card>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.subtle }]}>
              {APP_NAME} · 个人非官方工具 · 数据仅保存在本机
            </Text>
          </View>
        </View>
      </ScrollView>

      <Sheet
        visible={accountSheet !== null}
        onClose={() => setAccountSheet(null)}
        title={accountSheet === 'hotwater' ? '热水账户' : '洗衣账户'}
        subtitle={
          accountSheet === 'hotwater'
            ? '包含趣智热水与慧生活798，可分别登录、进入或退出'
            : '包含 U净洗衣与社慧通洗衣，可分别登录、进入或退出'
        }
      >
        <AccountRow
          icon={Droplets}
          tone="blue"
          title="趣智热水"
          subtitle={qzhq ? `已登录 ${maskPhone(qzhq.telPhone)}` : '未登录 · 宿舍热水 / 直饮水'}
          logged={Boolean(qzhq)}
          show={accountSheet === 'hotwater'}
          onOpen={() => {
            setAccountSheet(null)
            void setUtilityProvider('qzhq')
            router.push({ pathname: '/(tabs)/life', params: { segment: 'water' } })
          }}
          onLogout={() => {
            appAlert('退出趣智热水', '退出后将无法控制热水表与饮水机，设备绑定仍会保留。', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: () => {
                  void logoutQzhq()
                  setAccountSheet(null)
                },
              },
            ])
          }}
        />
        <AccountRow
          icon={Droplets}
          tone="teal"
          title="慧生活798"
          subtitle={life798 ? `已登录 ${maskPhone(life798.phone)}` : '未登录 · 洗浴 / 饮水'}
          logged={Boolean(life798)}
          show={accountSheet === 'hotwater'}
          onOpen={() => {
            setAccountSheet(null)
            void setUtilityProvider('life798')
            router.push({ pathname: '/(tabs)/life', params: { segment: 'water' } })
          }}
          onLogout={() => {
            appAlert('退出慧生活798', '退出后钱包余额、设备状态与消费记录将不再显示，可随时重新登录。', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: () => {
                  void logoutLife798()
                  setAccountSheet(null)
                },
              },
            ])
          }}
        />
        <AccountRow
          icon={WashingMachine}
          tone="violet"
          title="U净洗衣"
          subtitle={ujingSession ? `已登录 ${maskPhone(ujingSession.mobile)}` : '未登录 · 支付宝付款'}
          logged={Boolean(ujingSession)}
          show={accountSheet === 'laundry'}
          onOpen={() => {
            setAccountSheet(null)
            void setLaundryProvider('ujing')
            router.push({ pathname: '/(tabs)/life', params: { segment: 'laundry' } })
          }}
          onLogout={() => {
            appAlert('退出 U净登录', '退出后将清除本机保存的 U净登录态与未完成订单记录。', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: () => {
                  void ujingLogout()
                  setAccountSheet(null)
                },
              },
            ])
          }}
        />
        <AccountRow
          icon={Shirt}
          tone="teal"
          title="社慧通洗衣"
          subtitle={shSession ? `已登录 ${maskPhone(shSession.phone)}` : '未登录 · 钱包余额支付'}
          logged={Boolean(shSession)}
          show={accountSheet === 'laundry'}
          onOpen={() => {
            setAccountSheet(null)
            void setLaundryProvider('shehuitong')
            router.push({ pathname: '/(tabs)/life', params: { segment: 'laundry' } })
          }}
          onLogout={() => {
            appAlert('退出社慧通登录', '退出后将清除本机保存的社慧通 Cookie 与当前订单记录。', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: () => {
                  void shLogout()
                  setAccountSheet(null)
                },
              },
            ])
          }}
        />
      </Sheet>

      <Sheet
        visible={legalOpen}
        onClose={() => setLegalOpen(false)}
        title="协议与隐私"
        subtitle="点击查看完整条款"
      >
        <View style={styles.sheetList}>
          {legalRows.map((item, index) => (
            <ListRow
              key={item.key}
              icon={item.icon}
              tone={item.tone}
              title={item.label}
              subtitle={item.sub}
              showChevron
              last={index === legalRows.length - 1}
              onPress={() => {
                setLegalOpen(false)
                router.push({ pathname: '/legal', params: { doc: item.doc } })
              }}
            />
          ))}
        </View>
      </Sheet>

      <Sheet
        visible={aboutOpen}
        onClose={() => setAboutOpen(false)}
        title="关于与更新"
        subtitle="版本、缓存与开发者信息"
      >
        <View style={[styles.versionRow, { borderBottomColor: colors.line }]}>
          <PressableScale
            onPress={handleVersionTap}
            onLongPress={handleVersionLongPress}
            delayLongPress={5000}
            style={styles.versionTapArea}
          >
            <IconTile icon={Download} tone="amber" size={38} iconSize={18} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.versionLabel, { color: colors.text }]} numberOfLines={1}>
                {APP_NAME} v{version.name}（{version.code}）
              </Text>
              <Text style={[styles.versionSub, { color: colors.muted }]} numberOfLines={1}>
                {versionStatus}
              </Text>
            </View>
          </PressableScale>
          <PressableScale
            onPress={() => void update.check()}
            disabled={update.checking || update.downloading}
            style={[
              styles.smallBtn,
              { backgroundColor: colors.amber + '22' },
              (update.checking || update.downloading) && { opacity: 0.6 },
            ]}
          >
            <Text style={[styles.smallBtnText, { color: colors.amber }]}>检查更新</Text>
          </PressableScale>
        </View>

        {adminLogin ? (
          <ListRow
            icon={Megaphone}
            tone="blue"
            title="公告发布后台"
            subtitle={`已验证管理员 · ${adminLogin} · 仅本机可见`}
            showChevron
            onPress={() => {
              setAboutOpen(false)
              router.push('/announcement-admin')
            }}
          />
        ) : null}

        {available && latest ? (
          <View style={[styles.updateBox, { borderBottomColor: colors.line }]}>
            <Text style={[styles.updateTitle, { color: colors.text }]}>
              新版本 {latest.versionName}
              {latest.size ? ` · ${formatSize(latest.size)}` : ''}
            </Text>
            {updateNotes.map((item, index) => (
              <Text
                key={`${index}-${item}`}
                style={[styles.updateNote, { color: colors.muted }]}
              >
                · {item}
              </Text>
            ))}
            {update.downloading ? (
              <View style={styles.downloadBox}>
                <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
                  <View
                    style={[
                      styles.progressBar,
                      { width: `${update.progress}%`, backgroundColor: colors.indigo },
                    ]}
                  />
                </View>
                <Text style={[styles.progressText, { color: colors.muted }]}>
                  正在下载 {update.progress}%
                </Text>
              </View>
            ) : (
              <PressableScale
                onPress={install}
                style={[styles.updateBtn, { backgroundColor: colors.indigo }]}
              >
                <Download size={15} color={colors.onAccent} />
                <Text style={[styles.updateBtnText, { color: colors.onAccent }]}>
                  下载并安装更新
                </Text>
              </PressableScale>
            )}
          </View>
        ) : null}

        <ListRow
          icon={FolderGit2}
          tone="green"
          title="项目主页"
          subtitle="GitHub 开源仓库 · Hiroshi2233/hugongtong"
          showChevron
          onPress={openProject}
        />
        <ListRow
          icon={Mail}
          tone="amber"
          title="联系方式"
          subtitle="hiroshi233@foxmail.com · 点击复制"
          showChevron
          onPress={() => {
            void Clipboard.setStringAsync('hiroshi233@foxmail.com')
              .then(() => appAlert('已复制', '作者邮箱 hiroshi233@foxmail.com 已复制到剪贴板。'))
              .catch(() => appAlert('复制失败', '请稍后重试。'))
          }}
        />
        <ListRow
          icon={Trash2}
          tone="blue"
          title="清理缓存"
          subtitle={cacheSub}
          showChevron
          last={donation.hidden}
          onPress={clearCache}
        />
        {!donation.hidden ? (
          <ListRow
            icon={HeartHandshake}
            tone="amber"
            title={donation.text || '捐助开发者'}
            subtitle="支持开发者继续维护与更新"
            showChevron
            last
            onPress={openDonation}
          />
        ) : null}
        <View style={{ height: 12 }} />
      </Sheet>

      {showPicker ? (
        <DateTimePicker
          value={parseISODate(semesterStart)}
          mode="date"
          display="default"
          onChange={onDateChange}
        />
      ) : null}
    </View>
  )
}

function AccountRow({
  icon,
  tone,
  title,
  subtitle,
  logged,
  show,
  onOpen,
  onLogout,
}: {
  icon: LucideIcon
  tone: CleanTone
  title: string
  subtitle: string
  logged: boolean
  show: boolean
  onOpen: () => void
  onLogout: () => void
}) {
  const { colors } = useTheme()
  const styles = useStyles(colors)
  if (!show) return null
  return (
    <View style={[styles.accountSheetRow, { backgroundColor: colors.surfaceAlt }]}>
      <IconTile icon={icon} tone={tone} size={38} iconSize={17} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.accountSheetTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.accountSheetSub, { color: colors.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <PressableScale
        onPress={onOpen}
        style={[styles.accountSheetBtn, { backgroundColor: colors.indigoSoft }]}
      >
        <Text style={[styles.accountSheetBtnText, { color: colors.indigo }]}>
          {logged ? '进入' : '去登录'}
        </Text>
      </PressableScale>
      {logged ? (
        <PressableScale
          onPress={onLogout}
          style={[styles.accountSheetBtn, { backgroundColor: colors.redSoft }]}
        >
          <Text style={[styles.accountSheetBtnText, { color: colors.red }]}>退出</Text>
        </PressableScale>
      ) : null}
    </View>
  )
}

function createStyles(colors: ThemeColors, mode: ThemeMode) {
  return StyleSheet.create({
    root: { flex: 1 },
    content: { paddingHorizontal: 16 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    pageTitle: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 27,
      lineHeight: 34,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    profileCard: { padding: 0 },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    avatar: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    avatarText: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 19,
      fontWeight: '700',
    },
    profileName: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '700',
    },
    profileSub: {
      marginTop: 2,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12.5,
      lineHeight: 17,
    },
    infoWrap: {
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 16,
      paddingBottom: 6,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    infoLabel: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 13,
    },
    infoValue: {
      flex: 1,
      textAlign: 'right',
      fontFamily: CLEAN_FONT.medium,
      fontSize: 13.5,
      fontWeight: '600',
    },
    groupTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 16,
      marginBottom: 8,
      marginHorizontal: 4,
    },
    groupTitle: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 13,
      fontWeight: '600',
    },
    groupNote: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 12,
      fontWeight: '500',
    },
    listCard: { paddingHorizontal: 14, paddingVertical: 4 },
    rowValue: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 13,
      maxWidth: 150,
    },
    smallBtn: {
      paddingHorizontal: 11,
      height: 30,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },
    smallBtnText: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 12,
      fontWeight: '700',
    },
    accountSheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 10,
      borderRadius: 16,
      marginTop: 10,
    },
    accountSheetTitle: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 15,
      fontWeight: '600',
    },
    accountSheetSub: {
      marginTop: 1,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12,
      lineHeight: 16,
    },
    accountSheetBtn: {
      paddingHorizontal: 11,
      height: 30,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    accountSheetBtnText: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 12,
      fontWeight: '700',
    },
    sheetList: { paddingBottom: 8 },
    versionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    versionTapArea: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    versionLabel: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 14.5,
      fontWeight: '600',
    },
    versionSub: {
      marginTop: 1,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12,
    },
    updateBox: {
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    updateTitle: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 14.5,
      fontWeight: '700',
    },
    updateNote: {
      marginTop: 4,
      fontFamily: CLEAN_FONT.body,
      fontSize: 12.5,
      lineHeight: 18,
    },
    downloadBox: { marginTop: 10 },
    progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
    progressBar: { height: '100%', borderRadius: 3 },
    progressText: { marginTop: 6, fontFamily: CLEAN_FONT.body, fontSize: 12 },
    updateBtn: {
      marginTop: 10,
      height: 40,
      borderRadius: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    updateBtnText: {
      fontFamily: CLEAN_FONT.medium,
      fontSize: 13,
      fontWeight: '700',
    },
    footer: {
      alignItems: 'center',
      marginTop: 20,
    },
    footerText: {
      fontFamily: CLEAN_FONT.body,
      fontSize: 11.5,
    },
  })
}

function useStyles(colors: ThemeColors, mode?: ThemeMode) {
  return useMemo(() => createStyles(colors, mode ?? 'light'), [colors, mode])
}

const ProfileScreenMemo = memo(ProfileScreen)

export default function ProfileTabScreen() {
  return (
    <TabBlurTarget name="profile">
      <ProfileScreenMemo />
    </TabBlurTarget>
  )
}
