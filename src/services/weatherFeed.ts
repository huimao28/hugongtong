import type { WeatherLocation } from '../types'
import type { ForecastData } from './weather'
import { weatherLocationKey } from './weather'
import { normalizeQWeatherV1, normalizeQWeatherV7 } from './qweather'
import { AI_BASE_URL } from '../config'

/**
 * 从 ai-feed-server 的 /weather.json 取云端缓存的天气（和风原始三段数据），
 * 复用 App 现有的归一化逻辑，避免服务端和客户端两套解析。
 */

const FETCH_TIMEOUT_MS = 6000

type V1Args = Parameters<typeof normalizeQWeatherV1>
type V7Args = Parameters<typeof normalizeQWeatherV7>

interface WeatherFeedPayload {
  schema?: number
  updatedAt?: number
  source?: string
  stale?: boolean
  data?: Record<string, unknown>
}

export async function fetchWeatherFromServer(
  location: WeatherLocation,
  signal?: AbortSignal,
): Promise<ForecastData> {
  if (!AI_BASE_URL) throw new Error('未配置 AI_BASE_URL')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(`${AI_BASE_URL}/weather.json`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`天气服务返回 ${res.status}`)
    const payload = (await res.json()) as WeatherFeedPayload
    const data = payload?.data ?? {}
    let forecast: ForecastData

    if (payload.source === 'qweather-v1') {
      const current = data.current as V1Args[1] | undefined
      const hours = data.hours as V1Args[2] | undefined
      const days = data.days as V1Args[3] | undefined
      if (!current || !Array.isArray(hours) || !Array.isArray(days) || !hours.length || !days.length) {
        throw new Error('天气数据不完整')
      }
      forecast = normalizeQWeatherV1(location, current, hours, days, null)
    } else if (payload.source === 'qweather-v7') {
      const now = data.now as V7Args[1] | undefined
      const hourly = data.hourly as V7Args[2] | undefined
      const daily = data.daily as V7Args[3] | undefined
      if (!now || !hourly || !daily) throw new Error('天气数据不完整')
      forecast = normalizeQWeatherV7(location, now, hourly, daily, null)
    } else {
      throw new Error('未知天气数据源')
    }

    const updatedAt =
      typeof payload.updatedAt === 'number' && payload.updatedAt > 0
        ? payload.updatedAt
        : forecast.updatedAt
    return {
      ...forecast,
      updatedAt,
      source: payload.stale ? '和风天气 · 云端缓存（可能过期）' : '和风天气 · 云端缓存',
      locationKey: weatherLocationKey(location),
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
