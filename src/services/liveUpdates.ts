import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  getLiveUpdatesNative,
  type NativeLivePayload,
  type NativeLiveStatus,
} from '../../modules/live-updates'
import type { Course, ScheduleSettings } from '../types'
import { buildPeriodTimes, findLiveAndNext, listUpcomingSlots } from '../utils/schedule'
import type { UjingWasherOrder } from './ujing'

/** 三种会出现在状态栏 / 锁屏的实时事项 */
export type LiveKind = 'class' | 'shower' | 'laundry'

export const LIVE_KINDS: LiveKind[] = ['class', 'shower', 'laundry']

/** 真实任务的通知 id（与原生 LiveUpdatesManager.LIVE_IDS 对齐） */
export const LIVE_IDS: Record<LiveKind, number> = {
  class: 4101,
  shower: 4102,
  laundry: 4103,
}

/** 「试一下」预览的通知 id（与原生 LiveUpdatesManager.PREVIEW_IDS 对齐） */
export const PREVIEW_IDS: Record<LiveKind, number> = {
  class: 4201,
  shower: 4202,
  laundry: 4203,
}

export interface LiveTask {
  kind: LiveKind
  title: string
  text: string
  shortText: string
  /** 0 ~ 1 */
  progress: number
  /** 没有总时长的事项（比如正在洗浴）用不确定进度 */
  indeterminate?: boolean
  /** epoch ms；到点后通知自动消失 */
  timeoutAt: number
  /** 开始时刻（洗澡）：原生前台服务按它自己在后台刷新「已用 X 分」，不靠 JS 定时器 */
  startedAt?: number
}

export interface LiveUpdateSettings {
  enabled: boolean
  class: boolean
  shower: boolean
  laundry: boolean
}

export const LIVE_SETTINGS_KEY = 'hgt.liveupdates.v1'

export const DEFAULT_LIVE_SETTINGS: LiveUpdateSettings = {
  enabled: true,
  class: true,
  shower: true,
  laundry: true,
}

let settings: LiveUpdateSettings = { ...DEFAULT_LIVE_SETTINGS }
let settingsLoaded = false
const listeners = new Set<() => void>()

export function getLiveSettings(): LiveUpdateSettings {
  return settings
}

/** 立刻让桥接组件重新算一遍（授权完成、从系统设置返回时调用） */
export function kickLiveUpdates(): void {
  emitLiveSettings()
}
export function getLiveSettingsLoaded(): boolean {
  return settingsLoaded
}

export function subscribeLiveSettings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function emitLiveSettings() {
  listeners.forEach((listener) => {
    try {
      listener()
    } catch {
      /* 单个订阅者异常不影响其他订阅者 */
    }
  })
}

export async function loadLiveSettings(): Promise<LiveUpdateSettings> {
  if (settingsLoaded) return settings
  try {
    const raw = await AsyncStorage.getItem(LIVE_SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LiveUpdateSettings>
      settings = {
        enabled: parsed.enabled !== false,
        class: parsed.class !== false,
        shower: parsed.shower !== false,
        laundry: parsed.laundry !== false,
      }
    }
  } catch {
    /* 读取失败时沿用默认值 */
  }
  settingsLoaded = true
  emitLiveSettings()
  return settings
}

export async function setLiveSettings(patch: Partial<LiveUpdateSettings>): Promise<void> {
  settings = { ...settings, ...patch }
  settingsLoaded = true
  emitLiveSettings()
  try {
    await AsyncStorage.setItem(LIVE_SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* 存储失败不影响当前设置 */
  }
}

export function formatRemain(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000))
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`
  }
  return `${totalMinutes} 分钟`
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** 胶囊里的短文字：32分 / 1时5分（带场景词时更短） */
export function formatShort(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000))
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return minutes > 0 ? `${hours}时${minutes}分` : `${hours}时`
  }
  return `${totalMinutes}分`
}

/** 钟点：8:30 / 11:10（24 小时制，小时不补零） */
export function formatClock(date: Date): string {
  const h = date.getHours()
  const m = date.getMinutes()
  return `${h}:${m < 10 ? '0' : ''}${m}`
}

export function hexToColorInt(hex: string): number {
  const clean = (hex || '').replace('#', '').trim()
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.slice(0, 6)
  const value = parseInt(full, 16)
  return Number.isFinite(value) ? value : 0x4f6ef7
}

/** 上课前多久开始提醒 */
export const CLASS_REMIND_BEFORE_MS = 30 * 60 * 1000

/**
 * 课程场景：上课前 30 分钟出现，文案是钟点（「8:30 上课」），
 * 上课后改成「11:10 下课」，下课后消失。钟点不会过时，所以不需要刷新。
 */
export function buildClassTask(
  now: Date,
  courses: Course[],
  schedule: ScheduleSettings,
  semesterStart: string,
): LiveTask | null {
  if (!courses.length) return null
  const times = buildPeriodTimes(schedule)
  const { live, next } = findLiveAndNext(courses, semesterStart, times, now, schedule.weekStart)

  if (live) {
    const startAt = live.start.getTime()
    const endAt = live.end.getTime()
    if (endAt <= now.getTime()) return null
    const location = live.course.location?.trim()
    const windowStart = startAt - CLASS_REMIND_BEFORE_MS
    const clock = `${formatClock(live.end)} 下课`
    return {
      kind: 'class',
      title: `上课中 · ${live.course.name}`,
      text: location ? `${clock} · ${location}` : clock,
      shortText: clock,
      progress: clamp01((now.getTime() - windowStart) / Math.max(1, endAt - windowStart)),
      timeoutAt: endAt,
    }
  }

  if (next) {
    const startAt = next.start.getTime()
    const endAt = next.end.getTime()
    const remain = startAt - now.getTime()
    if (remain > 0 && remain <= CLASS_REMIND_BEFORE_MS) {
      const location = next.course.location?.trim()
      const windowStart = startAt - CLASS_REMIND_BEFORE_MS
      const clock = `${formatClock(next.start)} 上课`
      return {
        kind: 'class',
        title: `即将上课 · ${next.course.name}`,
        text: location ? `${clock} · ${location}` : clock,
        shortText: clock,
        progress: clamp01((now.getTime() - windowStart) / Math.max(1, endAt - windowStart)),
        timeoutAt: endAt,
      }
    }
  }

  return null
}

/** 正在洗浴：开启热水后计时，显示已经用了多久（带上余额），停止后自动消失 */
export interface HotWaterActive {
  deviceId: string
  startedAt: number
  deviceName?: string
}

const HOT_WATER_MAX_MS = 3 * 60 * 60 * 1000

export function buildHotWaterTask(
  now: number,
  active: HotWaterActive | null,
  balance?: number | null,
): LiveTask | null {
  if (!active) return null
  const elapsed = now - active.startedAt
  if (elapsed < 0 || elapsed > HOT_WATER_MAX_MS) return null
  const elapsedText = formatRemain(elapsed)
  const balanceText =
    typeof balance === 'number' && Number.isFinite(balance) && balance >= 0
      ? ` · 余额 ¥${balance.toFixed(2)}`
      : ''
  const name = active.deviceName?.trim()
  return {
    kind: 'shower',
    title: name ? `热水使用中 · ${name}` : '热水使用中',
    text: `已用 ${elapsedText}${balanceText}`,
    shortText: `已用 ${formatShort(elapsed)}`,
    progress: 0,
    indeterminate: true,
    timeoutAt: active.startedAt + HOT_WATER_MAX_MS,
    startedAt: active.startedAt,
  }
}

/** 洗衣倒计时：U净订单洗涤中（status 40）时显示剩余时间 */
export function buildLaundryTask(now: Date, order: UjingWasherOrder | null): LiveTask | null {
  if (!order) return null
  if (order.status !== '40' || !(order.remainTimeSeconds > 0)) return null
  const endAt = order.fetchedAt + order.remainTimeSeconds * 1000
  const remain = endAt - now.getTime()
  if (remain <= 0) return null
  const totalMs = order.countDownSeconds > 0 ? order.countDownSeconds * 1000 : order.remainTimeSeconds * 1000
  const device = order.deviceNo?.trim()
  const clock = `${formatClock(new Date(endAt))} 结束`
  return {
    kind: 'laundry',
    title: device ? `洗衣中 · ${device} 号机` : '洗衣中',
    text: clock,
    shortText: clock,
    progress: clamp01(1 - remain / Math.max(1, totalMs)),
    timeoutAt: endAt,
  }
}

function toPayload(id: number, task: LiveTask, accent: string): NativeLivePayload {
  return {
    id,
    title: task.title,
    text: task.text,
    shortText: task.shortText,
    progress: clamp01(task.progress),
    color: hexToColorInt(accent),
    icon: task.kind,
    indeterminate: Boolean(task.indeterminate),
    timeoutAt: task.timeoutAt,
  }
}

const lastSignature: Record<string, string> = {}

async function pushPayload(id: number, payload: NativeLivePayload | null): Promise<void> {
  const native = getLiveUpdatesNative()
  if (!native) return
  const key = String(id)
  const signature = payload ? JSON.stringify(payload) : 'cancel'
  if (lastSignature[key] === signature) return
  lastSignature[key] = signature
  try {
    if (payload) await native.post(payload)
    else await native.cancel(id)
  } catch {
    delete lastSignature[key]
  }
}

/** 把当前算出来的任务同步给原生：有的发/更新，没有的取消 */
export async function syncLiveUpdates(tasks: LiveTask[], accent: string): Promise<void> {
  const byKind = new Map<LiveKind, LiveTask>()
  tasks.forEach((task) => byKind.set(task.kind, task))
  for (const kind of LIVE_KINDS) {
    const task = byKind.get(kind)
    await pushPayload(LIVE_IDS[kind], task ? toPayload(LIVE_IDS[kind], task, accent) : null)
  }
}

// ---------------------------------------------------------------- 预览（试一下）

interface PreviewWindow {
  kind: LiveKind
  title: string
  startAt: number
  endAt: number
  text: (remainText: string, elapsedText: string) => string
  shortText?: (remainMs: number, elapsedMs: number) => string
  indeterminate?: boolean
}

const previewWindows: Partial<Record<LiveKind, PreviewWindow>> = {}

function previewTask(window: PreviewWindow, now: number): LiveTask | null {
  const remain = window.endAt - now
  if (remain <= 0) return null
  const elapsed = Math.max(0, now - window.startAt)
  const remainText = formatRemain(remain)
  const elapsedText = formatRemain(elapsed)
  return {
    kind: window.kind,
    title: window.title,
    text: window.text(remainText, elapsedText),
    shortText: window.shortText ? window.shortText(remain, elapsed) : formatShort(remain),
    progress: clamp01((now - window.startAt) / Math.max(1, window.endAt - window.startAt)),
    indeterminate: window.indeterminate,
    timeoutAt: window.endAt,
  }
}

/** 开始一条预览：上课 / 热水 / 洗衣各一条，30 多分钟内持续倒数 */
export async function previewLiveKind(kind: LiveKind, accent: string): Promise<boolean> {
  if (!getLiveUpdatesNative()) return false
  const now = Date.now()
  if (kind === 'class') {
    const endAt = now + 32 * 60000
    previewWindows.class = {
      kind: 'class',
      title: '上课中 · 高等数学',
      startAt: now - 13 * 60000,
      endAt,
      text: () => `${formatClock(new Date(endAt))} 下课 · 教 1-201`,
      shortText: () => `${formatClock(new Date(endAt))} 下课`,
    }
  } else if (kind === 'shower') {
    previewWindows.shower = {
      kind: 'shower',
      title: '热水使用中 · 3 号机',
      startAt: now - 12 * 60000,
      endAt: now + 18 * 60000,
      indeterminate: true,
      text: (_remain, elapsed) => `已用 ${elapsed} · 余额 ¥12.50`,
      shortText: (_remain, elapsed) => `已用 ${formatShort(elapsed)}`,
    }
  } else {
    const endAt = now + 32 * 60000
    previewWindows.laundry = {
      kind: 'laundry',
      title: '洗衣中 · 3 号机',
      startAt: now - 13 * 60000,
      endAt,
      text: () => `${formatClock(new Date(endAt))} 结束`,
      shortText: () => `${formatClock(new Date(endAt))} 结束`,
    }
  }
  await refreshLivePreviews(accent)
  return true
}

/** 刷新所有还在有效期内的预览（由桥接组件每 15 秒调用一次） */
export async function refreshLivePreviews(accent: string): Promise<void> {
  if (!getLiveUpdatesNative()) return
  const now = Date.now()
  for (const kind of LIVE_KINDS) {
    const window = previewWindows[kind]
    if (!window) continue
    if (!settings.enabled || !settings[kind]) {
      // 总开关 / 场景开关关掉了：预览也一起撤掉，别让它一直挂着
      delete previewWindows[kind]
      await pushPayload(PREVIEW_IDS[kind], null)
      continue
    }
    const task = previewTask(window, now)
    if (!task) {
      delete previewWindows[kind]
      await pushPayload(PREVIEW_IDS[kind], null)
      continue
    }
    await pushPayload(PREVIEW_IDS[kind], toPayload(PREVIEW_IDS[kind], task, accent))
  }
}

export function hasLivePreviews(): boolean {
  return LIVE_KINDS.some((kind) => Boolean(previewWindows[kind]))
}

export async function stopLivePreviews(): Promise<void> {
  for (const kind of LIVE_KINDS) {
    delete previewWindows[kind]
    await pushPayload(PREVIEW_IDS[kind], null)
  }
}

/** 原生能力 / 权限状态（原生模块不可用时返回 null） */
export function getLiveStatus(): NativeLiveStatus | null {
  const native = getLiveUpdatesNative()
  if (!native) return null
  try {
    return native.getStatus()
  } catch {
    return null
  }
}

export function isLiveNativeAvailable(): boolean {
  return Boolean(getLiveUpdatesNative())
}

/** 打开系统里本应用的「实时动态 / 流体云」开关页（ColorOS 的「显示实时活动」就在这）；打不开返回 false */
export async function openLivePromotionSettings(): Promise<boolean> {
  const native = getLiveUpdatesNative()
  if (!native) return false
  try {
    return await native.openPromotionSettings()
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- 后台闹钟（App 被杀也能弹）

export interface ClassAlarmEvent {
  at: number
  id: number
  action: 'post' | 'cancel'
  title?: string
  text?: string
  shortText?: string
  color?: number
  timeoutAt?: number
  icon?: string
  /** post 时用哪个通知渠道：live = 实时动态，done = 完成提醒（响铃） */
  channel?: 'live' | 'done'
}

/** 「洗完了」通知的 id（不占 4101-4103 / 4201-4203） */
export const DONE_ID = 4104
/** 最多给接下来几节课排闹钟 */
const ALARM_MAX_SLOTS = 6

/**
 * 交给原生 AlarmManager 的定点事件。每节课只有 3 个，文案是钟点，不用刷新：
 *   课前 30 分钟 -> 「8:30 上课」；到上课时间 -> 「11:10 下课」；到下课时间 -> 取消。
 * 洗衣：到点发一条「衣服洗好了」（没开 App 也会发）。
 */
export function buildAlarmEvents(
  now: Date,
  courses: Course[],
  schedule: ScheduleSettings,
  semesterStart: string,
  accent: string,
  classEnabled: boolean,
  laundryEnabled: boolean,
  order: UjingWasherOrder | null,
): ClassAlarmEvent[] {
  const color = hexToColorInt(accent)
  const nowMs = now.getTime()
  const events: ClassAlarmEvent[] = []

  if (classEnabled && courses.length) {
    const times = buildPeriodTimes(schedule)
    const slots = listUpcomingSlots(courses, semesterStart, times, now, schedule.weekStart, 3)
    for (const slot of slots.slice(0, ALARM_MAX_SLOTS)) {
      const startAt = slot.start.getTime()
      const endAt = slot.end.getTime()
      const location = slot.course.location?.trim()
      const withLoc = (body: string) => (location ? `${body} · ${location}` : body)
      const preAt = startAt - CLASS_REMIND_BEFORE_MS

      if (preAt > nowMs + 1000) {
        events.push({
          at: preAt,
          id: LIVE_IDS.class,
          action: 'post',
          title: `即将上课 · ${slot.course.name}`,
          text: withLoc(`${formatClock(slot.start)} 上课`),
          shortText: `${formatClock(slot.start)} 上课`,
          color,
          timeoutAt: endAt,
          icon: 'class',
        })
      }
      if (startAt > nowMs + 1000) {
        events.push({
          at: startAt,
          id: LIVE_IDS.class,
          action: 'post',
          title: `上课中 · ${slot.course.name}`,
          text: withLoc(`${formatClock(slot.end)} 下课`),
          shortText: `${formatClock(slot.end)} 下课`,
          color,
          timeoutAt: endAt,
          icon: 'class',
        })
      }
      if (endAt > nowMs + 1000) {
        events.push({ at: endAt, id: LIVE_IDS.class, action: 'cancel' })
      }
    }
  }

  if (laundryEnabled && order && order.status === '40' && order.remainTimeSeconds > 0) {
    const endAt = order.fetchedAt + order.remainTimeSeconds * 1000
    if (endAt > nowMs + 1000) {
      const device = order.deviceNo?.trim()
      events.push({
        at: endAt,
        id: DONE_ID,
        action: 'post',
        channel: 'done',
        title: '衣服洗好了',
        text: device ? `${device} 号机 · 已洗完` : '洗衣订单已洗完',
        shortText: '洗完了',
        color,
        icon: 'laundry',
      })
    }
  }

  return events.sort((a, b) => a.at - b.at)
}

let lastAlarmSignature = ''

/** 把闹钟清单交给原生（内容没变就不重复下发） */
export async function syncAlarms(events: ClassAlarmEvent[]): Promise<boolean> {
  const native = getLiveUpdatesNative()
  if (!native) return false
  const json = JSON.stringify(events)
  if (json === lastAlarmSignature) return true
  lastAlarmSignature = json
  try {
    await native.scheduleAlarms(json)
    return true
  } catch {
    lastAlarmSignature = ''
    return false
  }
}

/** 把已经发出去的通知全部撤掉（关总开关时用）：实时动态 + 试一下的预览 */
export async function cancelAllLive(): Promise<void> {
  for (const kind of LIVE_KINDS) delete previewWindows[kind]
  for (const key of Object.keys(lastSignature)) lastSignature[key] = ''
  const native = getLiveUpdatesNative()
  if (!native) return
  try {
    await native.cancelAll()
  } catch {
    /* 撤不掉就算了，下次同步还会再试 */
  }
}

/** 洗浴期间的前台服务：把进程稳住，JS 每 15 秒还能继续刷「已用 X 分」 */
export async function startHotWaterService(task: LiveTask, accent: string): Promise<boolean> {
  const native = getLiveUpdatesNative()
  if (!native) return false
  try {
    return await native.startHotWaterService(
      JSON.stringify({
        id: LIVE_IDS.shower,
        title: task.title,
        text: task.text,
        shortText: task.shortText,
        color: hexToColorInt(accent),
        icon: 'shower',
        timeoutAt: task.timeoutAt,
        startedAt: task.startedAt ?? Date.now(),
      }),
    )
  } catch {
    return false
  }
}

export async function stopHotWaterService(): Promise<void> {
  const native = getLiveUpdatesNative()
  if (!native) return
  try {
    await native.stopHotWaterService()
  } catch {
    /* ignore */
  }
}

/**
 * 测试：seconds 秒后弹一条提醒（验证划掉后台还能不能弹）。
 * 返回 2 = 精确闹钟已排上（准时），1 = 没给「闹钟和提醒」权限只能不精确排（会被拖到 1~2 分钟后），0 = 失败。
 */
export async function scheduleTestAlarm(seconds: number): Promise<number> {
  const native = getLiveUpdatesNative()
  if (!native) return 0
  try {
    return await native.scheduleTestAlarm(seconds)
  } catch {
    return 0
  }
}

/** 是否允许「闹钟和提醒」（精确闹钟）：没有的话后台闹钟会不准点 */
export function getExactAlarmAllowed(): boolean {
  const native = getLiveUpdatesNative()
  if (!native) return false
  try {
    return native.canScheduleExactAlarms()
  } catch {
    return false
  }
}

/** 跳系统「闹钟和提醒」授权页 */
export async function openExactAlarmSettings(): Promise<boolean> {
  const native = getLiveUpdatesNative()
  if (!native) return false
  try {
    return await native.openExactAlarmSettings()
  } catch {
    return false
  }
}
