/**
 * 解析仓库里的静态版本清单 `announcements/update.json`（纯函数，无 RN 依赖，便于 Node 单测）。
 *
 * 文件格式：
 * ```json
 * {
 *   "schema": 1,
 *   "stable": { "versionCode": 38, "versionName": "1.1.1", "apkUrl": "https://...", "sha256": "...", "size": 82450104, "notes": "...", "force": false, "publishedAt": 1798273904000 },
 *   "test":   { ...可选，测试版构建使用... }
 * }
 * ```
 * 也兼容顶层直接是一个版本对象（当作 stable 处理）。
 */
export interface ParsedUpdateManifest {
  versionCode: number
  versionName: string
  apkUrl: string
  sha256: string
  size: number
  notes: string
  force?: boolean
  publishedAt: number
  altUrls?: string[]
}

export type UpdateChannel = 'stable' | 'test'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    // 兼容秒级时间戳
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value)
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

export function normalizeUpdateManifest(value: unknown): ParsedUpdateManifest | null {
  const record = asRecord(value)
  if (!record) return null
  const versionName = String(record.versionName ?? '').trim()
  const apkUrl = String(record.apkUrl ?? '').trim()
  // apkUrl 必须是绝对 http(s) 地址，下载时不再有相对地址的基准域名
  if (!versionName || !isHttpUrl(apkUrl)) return null
  const rawCode = Number(record.versionCode)
  const versionCode = Number.isFinite(rawCode) && rawCode > 0 ? Math.trunc(rawCode) : 0
  const rawSha = String(record.sha256 ?? '').replace(/^sha256:/i, '').trim().toLowerCase()
  const sha256 = /^[0-9a-f]{64}$/.test(rawSha) ? rawSha : ''
  const rawSize = Number(record.size)
  const size = Number.isFinite(rawSize) && rawSize > 0 ? Math.trunc(rawSize) : 0
  const notes = typeof record.notes === 'string' ? record.notes : ''
  const force = record.force === true
  const publishedAt = parseTimestamp(record.publishedAt)
  const altUrls = Array.isArray(record.altUrls)
    ? record.altUrls
        .map((item) => String(item ?? '').trim())
        .filter(isHttpUrl)
    : []
  const manifest: ParsedUpdateManifest = {
    versionCode,
    versionName,
    apkUrl,
    sha256,
    size,
    notes,
    force,
    publishedAt,
  }
  if (altUrls.length > 0) manifest.altUrls = altUrls
  return manifest
}

export function pickUpdateManifest(raw: unknown, channel: UpdateChannel): ParsedUpdateManifest | null {
  const record = asRecord(raw)
  if (!record) return null
  const slot = channel === 'stable' ? record.stable : record.test
  if (slot !== undefined && slot !== null) return normalizeUpdateManifest(slot)
  // 兼容：顶层直接是版本对象时按正式版处理
  if (channel === 'stable' && (record.apkUrl !== undefined || record.versionName !== undefined)) {
    return normalizeUpdateManifest(record)
  }
  return null
}
