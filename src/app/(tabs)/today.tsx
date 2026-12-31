import { useCallback, useEffect, useMemo, useState } from 'react'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { LinearGradient } from 'expo-linear-gradient'
import { ChevronRight, MapPin } from 'lucide-react-native'
import { AppState, Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Card } from '../../components/CleanUI'
import { PaperPageHeader } from '../../components/PaperUI'
import { PressableScale } from '../../components/PressableScale'
import { TabBlurTarget } from '../../components/TabBlurTarget'
import { TimetableBannerHost } from '../../components/TimetableBanner'
import { WeatherIcon } from '../../components/WeatherIcon'
import { getCachedQuote, loadDailyQuote, quoteLine, quoteSlotKey, type DailyQuote } from '../../services/dailyQuote'
import { WEATHER_TEXT } from '../../services/weather'
import {
  getCachedXiaohu,
  loadXiaohu,
  xiaohuKey,
  type XiaohuBalances,
  type XiaohuContext,
  type XiaohuLine,
} from '../../services/xiaohu'
import { useApp } from '../../state/AppProvider'
import { useCharge } from '../../state/ChargeProvider'
import { useTheme } from '../../state/ThemeProvider'
import { useUtility } from '../../state/UtilityProvider'
import { CLEAN_FONT, CLEAN_RADIUS, cleanShadow } from '../../theme/clean'
import { isoDate, weekNumberFor, weekdayCN } from '../../utils/date'
import { isActive } from '../../utils/course'
import {
  buildPeriodTimes,
  countdownLabel,
  findLiveAndNext,
  type SessionSlot,
} from '../../utils/schedule'

const XIAOHU_AVATAR = require('../../../assets/xiaohu-avatar.png')

function formatClock(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function periodRange(slot: SessionSlot) {
  const { start, end } = slot.session
  return start === end ? `第 ${start} 节` : `第 ${start}-${end} 节`
}

interface TodaySlot {
  key: string
  course: SessionSlot['course']
  start: string
  end: string
  startAt: Date
  endAt: Date
  startPeriod: number
  endPeriod: number
}

function TodayScreenBody() {
  const { colors, mode } = useTheme()
  const dark = mode === 'dark'
  const insets = useSafeAreaInsets()
  const { courses, schedule, semesterStart, weather } = useApp()
  const { card, elec, life798Wallet } = useUtility()
  const { balance: chargeBalance } = useCharge()
  const [now, setNow] = useState(() => new Date())
  const [quote, setQuote] = useState<DailyQuote | null>(() => getCachedQuote())
  const [xiaohu, setXiaohu] = useState<XiaohuLine | null>(() => getCachedXiaohu())
  const [xiaohuLoading, setXiaohuLoading] = useState(false)
  const [foregroundTick, setForegroundTick] = useState(0)
  const todayIso = isoDate(now)
  const quoteKey = quoteSlotKey(now)

  // 首次进入、跨天或进入新的早/中/晚档位（now 每 30s 刷新）时各取一次；同一档位 loadDailyQuote 直接返回内存里的
  useEffect(() => {
    let alive = true
    void loadDailyQuote()
      .then((q) => {
        if (alive) setQuote(q)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [quoteKey])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])

  useFocusEffect(
    useCallback(() => {
      setNow(new Date())
      return undefined
    }, []),
  )

  const periods = useMemo(() => buildPeriodTimes(schedule), [schedule])
  const week = Math.max(1, weekNumberFor(now, semesterStart, schedule.weekStart))
  const { live, next } = useMemo(
    () => findLiveAndNext(courses, semesterStart, periods, now, schedule.weekStart),
    [courses, now, periods, schedule.weekStart, semesterStart],
  )
  const todayDay = ((now.getDay() + 6) % 7) + 1

  const todaySlots = useMemo<TodaySlot[]>(() => {
    const list: TodaySlot[] = []
    for (const course of courses) {
      for (const session of course.sessions) {
        if (session.day !== todayDay || session.start > periods.length) continue
        if (!isActive(session.weeks, week)) continue
        const startTime = periods[session.start - 1]
        const endTime = periods[Math.min(session.end, periods.length) - 1]
        if (!startTime || !endTime) continue
        const [sh, sm] = startTime.start.split(':').map(Number)
        const [eh, em] = endTime.end.split(':').map(Number)
        const startAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), sh, sm, 0, 0)
        const endAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), eh, em, 0, 0)
        list.push({
          key: `${course.id}|${session.start}|${session.end}`,
          course,
          start: startTime.start,
          end: endTime.end,
          startAt,
          endAt,
          startPeriod: session.start,
          endPeriod: Math.min(session.end, periods.length),
        })
      }
    }
    return list.sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
  }, [courses, now, periods, todayDay, week])

  const classCount = todaySlots.length
  const nextToday = next && isoDate(next.date) === todayIso ? next : null
  const heroSlot = live ?? nextToday
  const remainingToday = todaySlots.filter((item) => item.endAt.getTime() > now.getTime()).length
  const afterThis = Math.max(0, remainingToday - (live ? 1 : 0))

  const liveSlot = live
    ? todaySlots.find((item) => item.course.id === live.course.id && item.startPeriod === live.session.start) ?? null
    : null
  const nextSlot = nextToday
    ? todaySlots.find(
        (item) => item.course.id === nextToday.course.id && item.startPeriod === nextToday.session.start,
      ) ?? null
    : null

  // 给小湖的脱敏场景摘要：只传状态/课名/教室/时间/天气/余额数字（服务端只取档位，不落库）
  const xiaohuCtx = useMemo<XiaohuContext>(() => {
    const minutes = now.getHours() * 60 + now.getMinutes()
    let status = '空闲'
    if (live) status = '上课中'
    else if (minutes >= 23 * 60 || minutes < 6 * 60) status = '深夜'
    else if (nextToday && nextToday.start.getTime() - now.getTime() <= 30 * 60 * 1000) status = '课间休息'
    else if (classCount > 0 && remainingToday === 0) status = '今天的课已结束'
    else if (classCount === 0) status = '今天没课'
    else if (minutes < 8 * 60) status = '早八前'

    const weatherParts: string[] = []
    const current = weather.current
    const day = weather.getDay(now)
    if (current) weatherParts.push(`${WEATHER_TEXT[current.kind]} ${current.temp}℃`)
    if (day) {
      weatherParts.push(`今天 ${day.low}~${day.high}℃`)
      if (day.pop >= 40) weatherParts.push(`降水概率 ${day.pop}%`)
    }

    const balances: XiaohuBalances = {}
    if (card && Number.isFinite(card.balance)) balances.card = card.balance
    if (elec && Number.isFinite(elec.surplus)) balances.elec = elec.surplus
    if (life798Wallet && Number.isFinite(life798Wallet.balance)) balances.water = life798Wallet.balance
    const charge = Number.parseFloat(chargeBalance)
    if (Number.isFinite(charge) && charge > 0) balances.charge = charge

    const periodOf = (slot: TodaySlot) =>
      slot.startPeriod === slot.endPeriod ? `第 ${slot.startPeriod} 节` : `第 ${slot.startPeriod}-${slot.endPeriod} 节`
    const describe = (slot: TodaySlot) =>
      [slot.course.name, slot.course.location, `${slot.start}-${slot.end}`].filter(Boolean).join(' · ')

    return {
      status,
      period: liveSlot ? periodOf(liveSlot) : nextSlot ? `下一节 ${periodOf(nextSlot)}` : undefined,
      course: liveSlot ? describe(liveSlot) : undefined,
      next: nextSlot && nextSlot.key !== liveSlot?.key ? describe(nextSlot) : undefined,
      todayCount: classCount,
      doneCount: todaySlots.filter((item) => item.endAt.getTime() <= now.getTime()).length,
      weather: weatherParts.join(' '),
      balances: Object.keys(balances).length ? balances : undefined,
    }
  }, [now, live, liveSlot, nextSlot, nextToday, classCount, remainingToday, todaySlots, weather, card, elec, life798Wallet, chargeBalance])

  const xKey = useMemo(() => xiaohuKey(now, xiaohuCtx), [now, xiaohuCtx])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegroundTick((tick) => tick + 1)
    })
    return () => sub.remove()
  }, [])

  // 场景指纹变化（换课/换时段/天气变化）或回到前台时问一次小湖；是否真的发请求由 loadXiaohu 里的节流决定
  useEffect(() => {
    let alive = true
    void loadXiaohu(xiaohuCtx, {
      onCached: (line) => {
        if (alive) setXiaohu(line)
      },
      onRequest: () => {
        if (alive) setXiaohuLoading(true)
      },
    })
      .then((line) => {
        if (alive && line) setXiaohu(line)
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setXiaohuLoading(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xKey, foregroundTick])

  const openTimetable = () => router.push('/timetable')

  const xiaohuText = xiaohu?.text || ''
  const xiaohuTip = xiaohu?.tip || ''
  const xiaohuMood = xiaohu?.mood || ''
  const quoteIsAi = quote?.from === 'AI 生成'
  // 小湖/AI 的话不显示来源行；回退到一言、今日诗词时保留出处
  const displayFrom = xiaohuText || quoteIsAi ? '' : quote?.from || ''

  return (
    <View style={styles.root}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 8) + 104 }}
      >
        <View style={[styles.content, { paddingTop: insets.top + 6 }]}>
          <PaperPageHeader
            micro={`${now.getMonth() + 1}月${now.getDate()}日 · ${weekdayCN(now)} · 第 ${week} 周`}
            title={classCount > 0 ? `今天有 ${classCount} 节课` : '今天没有课'}
            right={
              weather.current ? (
                <View
                  style={[
                    styles.weatherPill,
                    { backgroundColor: colors.surface, boxShadow: cleanShadow(mode) },
                  ]}
                >
                  <WeatherIcon kind={weather.current.kind} size={22} />
                  <View style={styles.weatherCopy}>
                    <Text style={[styles.weatherTemp, { color: colors.text }]}>
                      {Math.round(weather.current.temp)}°
                    </Text>
                    <Text style={[styles.weatherDesc, { color: colors.muted }]} numberOfLines={1}>
                      {WEATHER_TEXT[weather.current.kind]}
                    </Text>
                  </View>
                </View>
              ) : undefined
            }
          />

          <TimetableBannerHost style={styles.noticeStrip} />

          {heroSlot ? (
            <PressableScale
              scaleTo={0.99}
              onPress={openTimetable}
              accessibilityRole="button"
              accessibilityLabel="下一节课"
              style={styles.heroTouch}
            >
              <View style={[styles.heroShadow, { boxShadow: cleanShadow(mode) }]}>
                <LinearGradient
                  colors={
                    dark
                      ? ['#1A2C45', '#172333', '#161E29']
                      : ['#E4F0FE', '#F2F8FF', '#FFFFFF']
                  }
                  locations={[0, 0.7, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.hero,
                    {
                      borderColor: dark ? 'rgba(79,163,245,0.22)' : 'rgba(30,123,219,0.10)',
                    },
                  ]}
                >
                  <View style={styles.heroTop}>
                    <Text style={[styles.heroLabel, { color: colors.indigo }]}>
                      {live ? `正在上课 · ${formatClock(live.start)}` : `下一节 · ${formatClock(heroSlot.start)}`}
                    </Text>
                    <View
                      style={[
                        styles.heroPill,
                        {
                          backgroundColor: dark ? 'rgba(79,163,245,0.22)' : colors.surface,
                          boxShadow: dark ? undefined : '0px 2px 8px rgba(30,123,219,0.14)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.heroPillText,
                          { color: dark ? '#A9D1FB' : colors.indigo },
                        ]}
                      >
                        {live
                          ? `距下课 ${countdownLabel(live.end, now)}`
                          : `还有 ${countdownLabel(heroSlot.start, now)}`}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.heroCourse, { color: colors.text }]} numberOfLines={2}>
                    {heroSlot.course.name}
                  </Text>

                  <View style={styles.heroMeta}>
                    <MapPin size={14} color={colors.muted} />
                    <Text style={[styles.heroMetaText, { color: colors.muted }]} numberOfLines={1}>
                      {[
                        heroSlot.course.location || '地点待定',
                        heroSlot.course.teacher,
                        periodRange(heroSlot),
                      ]
                        .filter(Boolean)
                        .join('  ·  ')}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.heroFoot,
                      { borderTopColor: dark ? 'rgba(255,255,255,0.08)' : colors.line },
                    ]}
                  >
                    <Text style={[styles.heroFootKey, { color: colors.muted }]}>
                      {formatClock(heroSlot.end)} 下课
                    </Text>
                    <Text style={[styles.heroFootVal, { color: colors.text }]}>
                      {afterThis > 0 ? `今天还有 ${afterThis} 节` : '今天最后一节'}
                    </Text>
                  </View>
                </LinearGradient>
              </View>
            </PressableScale>
          ) : null}

          {/* 小湖：首页固定的话筒位，换课/换时段/天气变化时自动换一句 */}
          <Card padded style={styles.quoteCard}>
            <View style={styles.xiaohuHead}>
              <Image source={XIAOHU_AVATAR} style={[styles.xiaohuAvatar, { borderColor: colors.line }]} />
              <View style={styles.xiaohuMeta}>
                <Text style={[styles.quoteLabel, { color: colors.indigo }]}>小湖</Text>
                {xiaohuMood ? (
                  <Text style={[styles.xiaohuMood, { color: colors.muted }]} numberOfLines={1}>
                    {xiaohuMood}
                  </Text>
                ) : null}
              </View>
            </View>
            <Text style={[styles.quoteText, { color: colors.text }]}>
              {xiaohuText || quoteLine(quote) || '慢一点也没关系，今天也是值得的一天。'}
            </Text>
            {xiaohuTip ? (
              <Text style={[styles.quoteTip, { color: colors.muted }]} numberOfLines={2}>
                {xiaohuTip}
              </Text>
            ) : null}
            {xiaohuLoading ? (
              <Text style={[styles.quoteFrom, { color: colors.muted }]} numberOfLines={1}>
                小湖正在想…
              </Text>
            ) : displayFrom ? (
              <Text style={[styles.quoteFrom, { color: colors.muted }]} numberOfLines={1}>
                —— {displayFrom}
              </Text>
            ) : null}
            {classCount === 0 ? (
              <PressableScale onPress={openTimetable} scaleTo={0.96} style={styles.quoteLink}>
                <Text style={[styles.quoteLinkText, { color: colors.indigo }]}>查看本周课表</Text>
                <ChevronRight size={15} color={colors.indigo} />
              </PressableScale>
            ) : null}
          </Card>

          {classCount > 0 ? (
            <>
              <View style={styles.sectionRow}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>今日课程</Text>
                <PressableScale onPress={openTimetable} scaleTo={0.96} style={styles.sectionMore}>
                  <Text style={[styles.sectionMoreText, { color: colors.indigo }]}>本周课表</Text>
                  <ChevronRight size={14} color={colors.indigo} />
                </PressableScale>
              </View>

              <View style={styles.dayList}>
                {todaySlots.map((item, index) => {
                  const isLive = item.startAt.getTime() <= now.getTime() && item.endAt.getTime() > now.getTime()
                  const isDone = item.endAt.getTime() <= now.getTime()
                  const isNext =
                    !isLive &&
                    !isDone &&
                    Boolean(nextToday) &&
                    nextToday?.course.id === item.course.id &&
                    nextToday?.session.start === item.startPeriod &&
                    nextToday?.session.end === item.endPeriod
                  const active = isLive || isNext
                  const last = index === todaySlots.length - 1
                  const tag = isLive
                    ? '上课中'
                    : isNext
                      ? '下一节'
                      : isDone
                        ? '已结束'
                        : item.startPeriod === item.endPeriod
                          ? `第 ${item.startPeriod} 节`
                          : `第 ${item.startPeriod}-${item.endPeriod} 节`
                  const meta = [item.course.location, item.course.teacher].filter(Boolean).join(' · ')
                  return (
                    <PressableScale
                      key={item.key}
                      scaleTo={0.985}
                      onPress={openTimetable}
                      style={styles.crow}
                    >
                      <View style={styles.ctime}>
                        <Text
                          style={[
                            styles.ctimeStart,
                            { color: isDone ? colors.subtle : colors.text },
                          ]}
                        >
                          {item.start}
                        </Text>
                        <Text style={[styles.ctimeEnd, { color: colors.subtle }]}>{item.end}</Text>
                      </View>
                      <View style={styles.crail}>
                        <View
                          style={[
                            styles.crailLine,
                            { backgroundColor: colors.line, bottom: last ? 18 : -10 },
                          ]}
                        />
                        <View
                          style={[
                            styles.crailDot,
                            {
                              borderColor: active
                                ? colors.indigo
                                : dark
                                  ? '#3A4757'
                                  : '#B9C7D9',
                              backgroundColor: active ? colors.indigo : colors.surface,
                            },
                          ]}
                        />
                      </View>
                      <View
                        style={[
                          styles.ccard,
                          {
                            backgroundColor: colors.surface,
                            opacity: isDone ? 0.55 : 1,
                            borderColor: active ? colors.indigo : 'transparent',
                            boxShadow: isDone
                              ? undefined
                              : active
                                ? dark
                                  ? '0px 8px 20px rgba(0,0,0,0.3)'
                                  : '0px 6px 18px rgba(30,123,219,0.12)'
                                : cleanShadow(mode),
                          },
                        ]}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[styles.ccardName, { color: colors.text }]} numberOfLines={1}>
                            {item.course.name}
                          </Text>
                          {meta ? (
                            <Text style={[styles.ccardMeta, { color: colors.muted }]} numberOfLines={1}>
                              {meta}
                            </Text>
                          ) : null}
                        </View>
                        <View
                          style={[
                            styles.ctag,
                            { backgroundColor: active ? colors.indigoSoft : colors.surfaceAlt },
                          ]}
                        >
                          <Text
                            style={[
                              styles.ctagText,
                              { color: active ? colors.indigo : colors.muted },
                            ]}
                          >
                            {tag}
                          </Text>
                        </View>
                      </View>
                    </PressableScale>
                  )
                })}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16 },
  noticeStrip: { marginTop: 12 },
  heroTouch: { marginTop: 14 },
  heroShadow: { borderRadius: CLEAN_RADIUS.card },
  hero: {
    borderRadius: CLEAN_RADIUS.card,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroLabel: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 13,
    fontWeight: '600',
  },
  heroPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroPillText: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  heroCourse: {
    marginTop: 12,
    fontFamily: CLEAN_FONT.body,
    fontSize: 23,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroMeta: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroMetaText: {
    flex: 1,
    fontFamily: CLEAN_FONT.body,
    fontSize: 13,
    fontWeight: '500',
  },
  heroFoot: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroFootKey: {
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    fontWeight: '500',
  },
  heroFootVal: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 13,
    fontWeight: '700',
  },
  weatherPill: {
    marginTop: 2,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weatherCopy: { alignItems: 'flex-end' },
  weatherTemp: {
    fontFamily: CLEAN_FONT.numeric,
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  weatherDesc: {
    marginTop: 1,
    fontFamily: CLEAN_FONT.medium,
    fontSize: 10.5,
    fontWeight: '600',
  },
  quoteCard: { marginTop: 14 },
  xiaohuHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  xiaohuAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    backgroundColor: '#E3F2FB',
  },
  xiaohuMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  xiaohuMood: {
    flexShrink: 1,
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
  },
  quoteLabel: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 15.5,
    fontWeight: '700',
  },
  quoteText: {
    marginTop: 8,
    fontFamily: CLEAN_FONT.body,
    fontSize: 17,
    lineHeight: 27,
    fontWeight: '600',
  },
  quoteTip: {
    marginTop: 6,
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    lineHeight: 18,
  },
  quoteFrom: {
    marginTop: 2,
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    lineHeight: 17,
  },
  quoteLink: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
  },
  quoteLinkText: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionRow: {
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: CLEAN_FONT.body,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  sectionMore: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  sectionMoreText: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 13,
    fontWeight: '600',
  },
  dayList: { gap: 10 },
  crow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  ctime: { width: 46, flexShrink: 0, alignItems: 'flex-end', paddingTop: 9 },
  ctimeStart: {
    fontFamily: CLEAN_FONT.numeric,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  ctimeEnd: {
    marginTop: 2,
    fontFamily: CLEAN_FONT.body,
    fontSize: 11.5,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },
  crail: { width: 12, flexShrink: 0, alignItems: 'center', position: 'relative' },
  crailLine: { position: 'absolute', top: 0, width: 2, backgroundColor: 'transparent' },
  crailDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 14,
    borderWidth: 2,
  },
  ccard: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: CLEAN_RADIUS.row,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  ccardName: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '700',
  },
  ccardMeta: {
    marginTop: 3,
    fontFamily: CLEAN_FONT.body,
    fontSize: 12.5,
    lineHeight: 17,
  },
  ctag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    flexShrink: 0,
  },
  ctagText: {
    fontFamily: CLEAN_FONT.medium,
    fontSize: 11,
    fontWeight: '600',
  },
})

export default function TodayScreen() {
  return (
    <TabBlurTarget name="today">
      <TodayScreenBody />
    </TabBlurTarget>
  )
}
