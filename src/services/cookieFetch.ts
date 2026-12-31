import { fetch as expoFetch } from 'expo/fetch'

export type CookieJar = Record<string, string>

export interface CookieFetchInit {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  signal?: AbortSignal
}

export function cookieHeader(jar?: CookieJar | null): string {
  if (!jar) return ''
  return Object.entries(jar)
    .filter(([name, value]) => Boolean(name) && Boolean(value))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
}

export function parseCookieString(raw?: string | null): CookieJar {
  const jar: CookieJar = {}
  if (!raw) return jar
  for (const part of raw.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (name) jar[name] = value
  }
  return jar
}

function splitCombinedSetCookie(value: string): string[] {
  const out: string[] = []
  let start = 0
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] !== ',') continue
    if (value[i + 1] !== ' ') continue
    const rest = value.slice(i + 2)
    if (/^[!#$%&'*+.^_`|~0-9A-Za-z-]+=/.test(rest)) {
      out.push(value.slice(start, i).trim())
      start = i + 2
    }
  }
  const tail = value.slice(start).trim()
  if (tail) out.push(tail)
  return out
}

export function extractSetCookies(res: unknown): string[] {
  const out: string[] = []
  try {
    const raw = (res as { _rawHeaders?: unknown })._rawHeaders
    if (Array.isArray(raw)) {
      for (const entry of raw) {
        if (!Array.isArray(entry) || entry.length < 2) continue
        if (String(entry[0]).toLowerCase() === 'set-cookie') out.push(String(entry[1]))
      }
    }
  } catch {
    /* 忽略内部头访问失败 */
  }
  if (out.length) return out
  try {
    const headers = (res as { headers?: unknown }).headers as
      | { getSetCookie?: () => string[]; get?: (name: string) => string | null }
      | undefined
    if (headers && typeof headers.getSetCookie === 'function') {
      const list = headers.getSetCookie()
      if (Array.isArray(list) && list.length) return list
    }
    const single = headers && typeof headers.get === 'function' ? headers.get('set-cookie') : null
    if (single) return splitCombinedSetCookie(single)
  } catch {
    /* 忽略 */
  }
  return out
}

export function mergeSetCookies(jar: CookieJar | undefined, setCookies: string[]): CookieJar {
  const next: CookieJar = { ...(jar ?? {}) }
  for (const raw of setCookies) {
    const first = raw.split(';')[0]?.trim() ?? ''
    const index = first.indexOf('=')
    if (index <= 0) continue
    const name = first.slice(0, index).trim()
    const value = first.slice(index + 1).trim()
    if (!name) continue
    if (!value || value.toLowerCase() === 'deleted') delete next[name]
    else next[name] = value
  }
  return next
}

function originOf(url: string): string {
  const match = /^(https?:\/\/[^/]+)/i.exec(url)
  return match ? match[1].toLowerCase() : ''
}

function resolveLocation(currentUrl: string, location: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(location)) return location
  if (location.startsWith('//')) {
    const scheme = /^(https?:)/i.exec(currentUrl)
    return `${scheme ? scheme[1] : 'https:'}${location}`
  }
  const origin = originOf(currentUrl)
  if (location.startsWith('/')) return `${origin}${location}`
  const base = currentUrl.split('?')[0]
  const slash = base.lastIndexOf('/')
  return `${base.slice(0, slash + 1)}${location}`
}

/**
 * 手动跟随重定向：每一跳的 Set-Cookie 都合并进 jar。
 * 之前用 redirect:'follow' + credentials:'omit' 时，如果服务端在 3xx 那一跳下发会话 Cookie，
 * 会自动跟随并丢掉中间响应的 Set-Cookie，导致登录后所有请求都被判成未登录。
 */
export async function cookieFetch(
  url: string,
  init: CookieFetchInit,
  jar?: CookieJar,
  onJar?: (next: CookieJar) => void,
  onSetCookieRaw?: (raw: string) => void,
): Promise<{ res: Awaited<ReturnType<typeof expoFetch>>; jar: CookieJar }> {
  let currentUrl = url
  let method: 'GET' | 'POST' = init.method ?? 'GET'
  let body = init.body
  let currentJar: CookieJar = { ...(jar ?? {}) }
  for (let hop = 0; hop <= 6; hop += 1) {
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(init.headers ?? {})) {
      if (key.toLowerCase() === 'cookie') continue
      headers[key] = value
    }
    // 只给同源请求带 Cookie，跨域跳转不泄露会话
    const cookie = originOf(currentUrl) === originOf(url) ? cookieHeader(currentJar) : ''
    if (cookie) headers['Cookie'] = cookie
    const res = await expoFetch(currentUrl, {
      method,
      headers,
      body,
      signal: init.signal,
      // 关闭原生 CookieManager 的隐式 Cookie，避免旧会话覆盖这里显式维护的 CookieJar。
      credentials: 'omit',
      redirect: 'manual',
    })
    const rawSetCookies = extractSetCookies(res)
    if (rawSetCookies.length) {
      for (const raw of rawSetCookies) onSetCookieRaw?.(raw)
    }
    const next = mergeSetCookies(currentJar, rawSetCookies)
    currentJar = next
    onJar?.(next)
    const location =
      res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!location) return { res, jar: next }
    const target = resolveLocation(currentUrl, location)
    if (
      method === 'POST' &&
      (res.status === 301 || res.status === 302 || res.status === 303)
    ) {
      method = 'GET'
      body = undefined
    }
    currentUrl = target
  }
  throw new Error('重定向次数过多，结果未确认')
}
