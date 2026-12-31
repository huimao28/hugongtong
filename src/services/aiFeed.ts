import AsyncStorage from '@react-native-async-storage/async-storage'
import { AI_BASE_URL } from '../config'

/**
 * 服务端预生成的 AI 寄语（ai-feed-server 的 /feed.json）。
 * 每天三档：早 06:00–11:29、中 11:30–16:59、晚 17:00–次日 05:59；凌晨沿用前一天的晚间档。
 * 服务端不可达时退回本地缓存；缓存也没有就返回 null，由调用方走一言 / 本地兜底。
 */

const CACHE_KEY = 'hgt.aifeed.v1'
const GITHUB_FEED_URL =
  'https://raw.githubusercontent.com/Hiroshi2233/hugongtong/main/announcements/ai-feed.json'
const REFRESH_GAP_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 5000

export type AiSlot = 'morning' | 'noon' | 'evening'

export interface AiSlotContent {
  at: number
  weather?: string
  quote: string
  tip: string
}

export interface AiFeed {
  schema: number
  date: string
  updatedAt: number
  slots: Partial<Record<AiSlot, AiSlotContent>>
  yesterday?: { date: string; slots: Partial<Record<AiSlot, AiSlotContent>> } | null
}

interface CacheState {
  feed: AiFeed
  fetchedAt: number
}

let cache: CacheState | null = null
let inflight: Promise<AiFeed | null> | null = null

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n))

/** 当前应展示的档位与日期（凌晨 00:00–05:59 取前一天的晚间档） */
export function slotNow(now = new Date()): { date: string; slot: AiSlot } {
  // 服务端按北京时间生成，这里固定按 UTC+8 计算，避免设备时区不同（如模拟器 GMT）导致取不到档位
  const cn = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const minutes = cn.getUTCHours() * 60 + cn.getUTCMinutes()
  let slot: AiSlot
  if (minutes < 6 * 60) slot = 'evening'
  else if (minutes < 11 * 60 + 30) slot = 'morning'
  else if (minutes < 17 * 60) slot = 'noon'
  else slot = 'evening'
  if (minutes < 6 * 60) cn.setUTCDate(cn.getUTCDate() - 1)
  return {
    date: `${cn.getUTCFullYear()}-${pad2(cn.getUTCMonth() + 1)}-${pad2(cn.getUTCDate())}`,
    slot,
  }
}

function normalizeSlotContent(raw: unknown): AiSlotContent | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const quote = typeof data.quote === 'string' ? data.quote.trim() : ''
  const tip = typeof data.tip === 'string' ? data.tip.trim() : ''
  if (!quote) return null
  return {
    at: Number(data.at) || 0,
    weather: typeof data.weather === 'string' ? data.weather : undefined,
    quote,
    tip,
  }
}

function normalizeSlots(raw: unknown): Partial<Record<AiSlot, AiSlotContent>> {
  const out: Partial<Record<AiSlot, AiSlotContent>> = {}
  if (!raw || typeof raw !== 'object') return out
  const data = raw as Record<string, unknown>
  for (const slot of ['morning', 'noon', 'evening'] as const) {
    const item = normalizeSlotContent(data[slot])
    if (item) out[slot] = item
  }
  return out
}

function normalizeFeed(raw: unknown): AiFeed | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const date = typeof data.date === 'string' ? data.date.trim() : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const y = data.yesterday && typeof data.yesterday === 'object' ? (data.yesterday as Record<string, unknown>) : null
  const yesterdayDate = y && typeof y.date === 'string' ? y.date.trim() : ''
  return {
    schema: 1,
    date,
    updatedAt: Number(data.updatedAt) || 0,
    slots: normalizeSlots(data.slots),
    yesterday: y && /^\d{4}-\d{2}-\d{2}$/.test(yesterdayDate)
      ? { date: yesterdayDate, slots: normalizeSlots(y.slots) }
      : null,
  }
}

function pickLine(feed: AiFeed | null, now = new Date()): { quote: string; tip: string } | null {
  if (!feed) return null
  const { date, slot } = slotNow(now)
  const entry =
    (feed.date === date ? feed.slots[slot] : undefined) ||
    (feed.yesterday && feed.yesterday.date === date ? feed.yesterday.slots[slot] : undefined) ||
    // 凌晨档：服务端若刚过零点才补生成晚间档，会记在“今天”的 evening 下，这里也认
    (slot === 'evening' && feed.date > date ? feed.slots.evening : undefined)
  if (!entry || !entry.quote) return null
  return { quote: entry.quote, tip: entry.tip || '' }
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    })
    if (!res.ok) return null
    return (await res.json()) as unknown
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 内存里已缓存、且属于当前档位的寄语（同步读，给首屏用） */
export function getCachedAiLine(): { quote: string; tip: string } | null {
  return pickLine(cache?.feed ?? null)
}

async function loadFeed(): Promise<AiFeed | null> {
  if (!cache) {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { feed?: unknown; fetchedAt?: number }
        const feed = normalizeFeed(parsed?.feed)
        if (feed) cache = { feed, fetchedAt: Number(parsed?.fetchedAt) || 0 }
      }
    } catch {
      /* 缓存坏了当没有 */
    }
  }
  if (cache && Date.now() - cache.fetchedAt < REFRESH_GAP_MS) return cache.feed

  let feed: AiFeed | null = null
  if (AI_BASE_URL) {
    feed = normalizeFeed(await fetchJson(`${AI_BASE_URL}/feed.json`))
  }
  if (!feed) {
    feed = normalizeFeed(await fetchJson(`${GITHUB_FEED_URL}?t=${Date.now()}`))
  }
  if (feed) {
    cache = { feed, fetchedAt: Date.now() }
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache))
    } catch {
      /* 存不下也不影响这次显示 */
    }
    return feed
  }
  return cache?.feed ?? null
}

/** 取当前档位的 AI 寄语；服务端与备用源都失败时返回旧缓存或 null */
export async function loadAiLine(): Promise<{ quote: string; tip: string } | null> {
  if (inflight) {
    const feed = await inflight
    return pickLine(feed)
  }
  inflight = loadFeed()
  try {
    const feed = await inflight
    return pickLine(feed)
  } finally {
    inflight = null
  }
}
