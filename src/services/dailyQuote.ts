import AsyncStorage from '@react-native-async-storage/async-storage'
import { AI_BASE_URL } from '../config'
import { loadAiLine, slotNow } from './aiFeed'

/**
 * 每日一句：优先用服务端预生成的 AI 寄语（每天早中晚三档，见 services/aiFeed.ts），
 * 拿不到再走「一言（hitokoto）」→「今日诗词（jinrishici）」→ 昨天的缓存 → 本地兜底句（按日期轮换）。
 * 取到就存本地，同一档位当天不再请求。有课日显示在今日页左上角（日期上方），无课日显示在「今日寄语」大卡里。
 */

const STORAGE_KEY = 'hgt.dailyquote.v2'
// 页头一行只能放十几个字（后面还有作者和右边的按钮），所以收紧到 18 字
const MAX_LEN = 18
// c=d 文学 / c=i 诗词 / c=k 哲学；min_length / max_length 按字数限制（字符数）
const HITOKOTO_API =
  'https://v1.hitokoto.cn/?c=d&c=i&c=k&encode=json&charset=utf-8&min_length=6&max_length=' + String(MAX_LEN)
// 今日诗词：免 token 的公开接口，返回 { content, origin, author, category }
const JINRISHICI_API = 'https://v1.jinrishici.com/all.json'

export interface DailyQuote {
  date: string
  text: string
  from?: string
  /** 早 / 中 / 晚档位（AI 寄语用），普通句子为空 */
  slot?: string
  /** AI 寄语附带的天气 / 时段提醒 */
  tip?: string
}

const FALLBACK: { text: string; from?: string }[] = [
  { text: '山高月小，水落石出', from: '苏轼' },
  { text: '长风破浪会有时，直挂云帆济沧海', from: '李白' },
  { text: '行到水穷处，坐看云起时', from: '王维' },
  { text: '竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生', from: '苏轼' },
  { text: '路漫漫其修远兮，吾将上下而求索', from: '屈原' },
  { text: '知之为知之，不知为不知，是知也', from: '论语' },
  { text: 'Stay hungry, stay foolish.', from: 'Steve Jobs' },
  { text: 'The only way out is through.', from: 'Robert Frost' },
  { text: '我思故我在', from: '笛卡尔' },
  { text: '生活不是等待风暴过去，而是学会在雨中跳舞' },
  { text: 'What we think, we become.' },
  { text: '世间所有的相遇，都是久别重逢' },
]

let current: DailyQuote | null = null
let inflight: Promise<DailyQuote> | null = null

function hashDay(key: string): number {
  let h = 0
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return h
}

function fallbackFor(key: string): DailyQuote {
  const item = FALLBACK[hashDay(key) % FALLBACK.length]
  return { date: key, text: item.text, from: item.from }
}

/** 去换行、压空格、去掉原文自带的首尾引号（统一由 quoteLine 加「」） */
function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[「『“"]+|[」』”"]+$/g, '')
    .trim()
}

/** 拼成一行：太长就截断；统一加「」 */
export function quoteLine(quote: DailyQuote | null | undefined): string {
  if (!quote || !quote.text) return ''
  const text = quote.text.length > MAX_LEN ? `${quote.text.slice(0, MAX_LEN)}…` : quote.text
  return `「${text}」`
}

/** 页头用的一行（带作者）：「……」—— 作者 */
export function quoteHeaderLine(quote: DailyQuote | null | undefined): string {
  if (!quote || !quote.text) return ''
  return quote.from ? `${quoteLine(quote)} —— ${quote.from}` : quoteLine(quote)
}

/** 内存里已经拿到的那句（同步读，给首屏用；没拿到返回 null） */
export function getCachedQuote(): DailyQuote | null {
  return current
}

/** 当前日期 + 档位的 key，日期或档位变化时今日页重新取一句 */
export function quoteSlotKey(now = new Date()): string {
  const { date, slot } = slotNow(now)
  return `${date}#${slot}`
}

async function fetchFromAi(key: string, slot: string): Promise<DailyQuote | null> {
  if (!AI_BASE_URL) return null
  try {
    const line = await loadAiLine()
    if (!line) return null
    const text = cleanText(line.quote)
    if (!text) return null
    return {
      date: key,
      slot,
      text,
      from: 'AI 生成',
      tip: cleanText(line.tip) || undefined,
    }
  } catch {
    return null
  }
}

async function fetchFromHitokoto(key: string): Promise<DailyQuote | null> {
  try {
    const res = await fetch(HITOKOTO_API, { headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const json = (await res.json()) as { hitokoto?: string; from?: string; from_who?: string | null }
    const text = cleanText(json?.hitokoto)
    if (!text) return null
    const from = cleanText(json?.from_who || json?.from)
    return { date: key, text, from: from || undefined }
  } catch {
    return null
  }
}

async function fetchFromJinrishici(key: string): Promise<DailyQuote | null> {
  try {
    const res = await fetch(JINRISHICI_API, { headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const json = (await res.json()) as { content?: string; author?: string; origin?: string }
    const text = cleanText(json?.content)
    if (!text || text.length < 5) return null
    const from = cleanText(json?.author || json?.origin)
    return { date: key, text, from: from || undefined }
  } catch {
    return null
  }
}

async function fetchQuote(key: string, slot: string): Promise<DailyQuote | null> {
  const ai = await fetchFromAi(key, slot)
  if (ai) return ai
  const primary = await fetchFromHitokoto(key)
  if (primary) return primary
  return fetchFromJinrishici(key)
}

/** 取当前档位的句子：内存 → 同档缓存 → 联网（AI → 一言 → 今日诗词）→ 旧缓存 → 本地兜底。同一档位只会真正请求一次。 */
export async function loadDailyQuote(): Promise<DailyQuote> {
  const { date: today, slot } = slotNow()
  if (current && current.date === today && current.slot === slot) return current
  if (inflight) return inflight

  inflight = (async () => {
    let cached: DailyQuote | null = null
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      if (raw) cached = JSON.parse(raw) as DailyQuote
    } catch {
      /* 缓存坏了就当没有 */
    }
    if (cached && cached.date === today && cached.slot === slot && cached.text) {
      current = cached
      return cached
    }

    const fetched = await fetchQuote(today, slot)
    if (fetched) {
      current = fetched
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(fetched))
      } catch {
        /* 存不下也不影响这次显示 */
      }
      return fetched
    }

    // 联网失败：有上一档 / 昨天的就先沿用（不写缓存，下次进 App 还会再试）；没有就用兜底句
    current = cached && cached.text
      ? { date: today, slot, text: cached.text, from: cached.from, tip: cached.tip }
      : { ...fallbackFor(today), slot }
    return current
  })()

  try {
    return await inflight
  } finally {
    inflight = null
  }
}
