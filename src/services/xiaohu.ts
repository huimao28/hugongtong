import AsyncStorage from '@react-native-async-storage/async-storage'
import { AI_BASE_URL } from '../config'

/**
 * 小湖：首页卡片上陪同学聊天的 AI 伙伴。
 * App 带上脱敏后的场景摘要（状态 / 课表 / 天气 / 余额档位）向服务端请求，
 * 服务端用快速模型生成一句话，并带上小湖自己的心情、最近的小事和最近说过的话（避免重复）。
 * 节流：场景指纹变了且距上次 ≥10 分钟，或距上次 ≥2 小时才请求；失败后 5 分钟内不重试。
 * 请求不到时返回本地缓存；没有缓存返回 null，由调用方退回预生成寄语 / 一言。
 */

const CACHE_KEY = 'hgt.xiaohu.v2'
const DEVICE_KEY = 'hgt.xiaohu.device'
const MIN_GAP_MS = 10 * 60 * 1000
const MAX_AGE_MS = 2 * 60 * 60 * 1000
const FAIL_BACKOFF_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 12_000
const JITTER_MS = 1500
const MAX_LAST = 3

export interface XiaohuBalances {
  card?: number
  elec?: number
  water?: number
  charge?: number
}

export interface XiaohuContext {
  /** 上课中 / 课间休息 / 空闲 / 今天的课已结束 / 今天没课 / 早八前 / 深夜 */
  status: string
  period?: string
  /** 正在上的课：课名 · 教室 · 起止时间 */
  course?: string
  /** 下一节：课名 · 开始时间 · 教室 */
  next?: string
  todayCount?: number
  doneCount?: number
  /** 天气摘要：霾 8℃ 今天 1~11℃ */
  weather?: string
  balances?: XiaohuBalances
}

export interface XiaohuLine {
  text: string
  tip?: string
  mood?: string
  at: number
}

interface CacheState {
  line: XiaohuLine | null
  key: string
  lastAt: number
  lastFailAt: number
  last: string[]
  prev: string
}

export interface XiaohuLoadHooks {
  /** 本地缓存读出来后立刻回调（首屏先显示旧句子） */
  onCached?: (line: XiaohuLine) => void
  /** 真正要发网络请求前回调（用于显示“小湖正在想…”） */
  onRequest?: () => void
}

let cache: CacheState | null = null
let hydrated = false
let hydrating: Promise<void> | null = null
let inflight: Promise<XiaohuLine | null> | null = null
let deviceId = ''

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n))

/** 北京时间（UTC+8）日期，与服务端一致，不受设备时区影响 */
function cnDate(now: Date): string {
  const d = new Date(now.getTime() + 8 * 3600 * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

/** 场景指纹：日期 + 状态/节次/课程 + 天气 + 低余额标记；变化时才考虑重新请求 */
export function xiaohuKey(now: Date, ctx: XiaohuContext): string {
  const b = ctx.balances || {}
  const low = [
    b.card != null && b.card < 10 ? 'c' : '',
    b.elec != null && b.elec < 10 ? 'e' : '',
    b.water != null && b.water < 10 ? 'w' : '',
    b.charge != null && b.charge < 5 ? 'g' : '',
  ]
    .filter(Boolean)
    .join('')
  return [cnDate(now), ctx.status, ctx.period || '', ctx.course || '', ctx.next || '', ctx.weather || '', low].join('|')
}

function contextSummary(ctx: XiaohuContext): string {
  const parts = [ctx.status]
  if (ctx.course) parts.push(`在上${ctx.course.split(' · ')[0]}`)
  if (ctx.next) parts.push(`下一节${ctx.next.split(' · ')[0]}`)
  return parts.filter(Boolean).join('，')
}

async function getDeviceId(): Promise<string> {
  if (deviceId) return deviceId
  try {
    const saved = await AsyncStorage.getItem(DEVICE_KEY)
    if (saved && saved.length >= 8) {
      deviceId = saved
      return deviceId
    }
  } catch {
    /* 读不到就重新生成 */
  }
  const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
  deviceId = `hgt-${rand}`
  try {
    await AsyncStorage.setItem(DEVICE_KEY, deviceId)
  } catch {
    /* 存不下也不影响本次 */
  }
  return deviceId
}

async function hydrate(): Promise<void> {
  if (hydrated) return
  if (!hydrating) {
    hydrating = (async () => {
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<CacheState> | null
          const line = parsed?.line
          if (parsed && line && typeof line.text === 'string' && line.text) {
            cache = {
              line: {
                text: line.text,
                tip: typeof line.tip === 'string' && line.tip ? line.tip : undefined,
                mood: typeof line.mood === 'string' && line.mood ? line.mood : undefined,
                at: Number(line.at) || 0,
              },
              key: typeof parsed.key === 'string' ? parsed.key : '',
              lastAt: Number(parsed.lastAt) || 0,
              lastFailAt: Number(parsed.lastFailAt) || 0,
              last: Array.isArray(parsed.last)
                ? parsed.last.filter((item): item is string => typeof item === 'string').slice(0, MAX_LAST)
                : [],
              prev: typeof parsed.prev === 'string' ? parsed.prev : '',
            }
          }
        }
      } catch {
        /* 缓存坏了当没有 */
      }
      hydrated = true
    })()
  }
  await hydrating
}

async function saveCache(): Promise<void> {
  if (!cache) return
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* 存不下也不影响这次显示 */
  }
}

/** 内存里已有的小湖（同步读，给首屏用） */
export function getCachedXiaohu(): XiaohuLine | null {
  return cache?.line ?? null
}

async function requestLine(ctx: XiaohuContext, prev: string, last: string[]): Promise<XiaohuLine | null> {
  if (!AI_BASE_URL) return null
  const device = await getDeviceId()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(`${AI_BASE_URL}/xiaohu`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ device, context: ctx, memory: { last, prev } }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as Record<string, unknown>
    const text = typeof data.text === 'string' ? data.text.trim() : ''
    if (!text) return null
    const tip = typeof data.tip === 'string' ? data.tip.trim() : ''
    const mood = typeof data.mood === 'string' ? data.mood.trim() : ''
    return {
      text,
      tip: tip || undefined,
      mood: mood || undefined,
      at: Number(data.at) || Date.now(),
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 取小湖当前该说的话；到点才真正请求，否则直接返回缓存 */
export async function loadXiaohu(ctx: XiaohuContext, hooks?: XiaohuLoadHooks): Promise<XiaohuLine | null> {
  await hydrate()
  if (cache?.line) hooks?.onCached?.(cache.line)
  if (!AI_BASE_URL) return cache?.line ?? null
  if (inflight) return inflight

  const now = Date.now()
  const key = xiaohuKey(new Date(now), ctx)
  const elapsed = cache ? now - cache.lastAt : Number.POSITIVE_INFINITY
  const due = !cache || !cache.line || elapsed >= MAX_AGE_MS || (key !== cache.key && elapsed >= MIN_GAP_MS)
  const cooling = Boolean(cache && cache.lastFailAt > 0 && now - cache.lastFailAt < FAIL_BACKOFF_MS)
  if (!due || cooling) return cache?.line ?? null

  inflight = (async () => {
    hooks?.onRequest?.()
    // 轻微随机延迟，避免同一时刻大量用户同时打到服务端
    await new Promise((resolve) => setTimeout(resolve, Math.random() * JITTER_MS))
    const line = await requestLine(ctx, cache?.prev || '', cache?.last || [])
    const doneAt = Date.now()
    if (!line) {
      const base: CacheState = cache ?? { line: null, key: '', lastAt: 0, lastFailAt: 0, last: [], prev: '' }
      base.lastFailAt = doneAt
      cache = base
      await saveCache()
      return cache.line
    }
    const last = [line.text, ...(cache?.last || [])]
      .filter((text, index, arr) => Boolean(text) && arr.indexOf(text) === index)
      .slice(0, MAX_LAST)
    cache = {
      line,
      key,
      lastAt: doneAt,
      lastFailAt: 0,
      last,
      prev: contextSummary(ctx),
    }
    await saveCache()
    return line
  })()
  try {
    return await inflight
  } finally {
    inflight = null
  }
}
