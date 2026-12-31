import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import * as FileSystem from 'expo-file-system/legacy'
import * as IntentLauncher from 'expo-intent-launcher'
import { sha256 } from 'js-sha256'
import { toByteArray } from 'base64-js'
import { NativeModules, Platform } from 'react-native'
import { GITHUB_MIRROR_PREFIXES } from '../config'
import {
  pickUpdateManifest,
  type ParsedUpdateManifest,
  type UpdateChannel,
} from '../utils/updateManifest'
import { clearCachedUpdateApks } from './cache'

export const GITHUB_REPO = 'Hiroshi2233/hugongtong'
export const UPDATE_MANIFEST_BRANCH = 'main'
export const UPDATE_MANIFEST_PATH = 'announcements/update.json'

const GITHUB_API = 'https://api.github.com'
const GITHUB_LATEST_RELEASE_API = `${GITHUB_API}/repos/${GITHUB_REPO}/releases/latest`
const GITHUB_RELEASES_API = `${GITHUB_API}/repos/${GITHUB_REPO}/releases?per_page=50`
const UPDATE_MANIFEST_CACHE_KEY = 'hgt.update.manifest.v1'
const MANIFEST_TIMEOUT_MS = 6000
const MULTI_THREADS = 6
const SLOW_SPEED_BPS = 40 * 1024
const VERY_SLOW_SPEED_BPS = 20 * 1024

/** 测试版构建（版本名含 -test 或构建时设置 EXPO_PUBLIC_BUILD_CHANNEL=test）只检测测试预发布。 */
export const IS_TEST_BUILD =
  (process.env.EXPO_PUBLIC_BUILD_CHANNEL ?? '').trim().toLowerCase() === 'test' ||
  /(?:^|[-_.])test(?:$|[-_.])/i.test(Application.nativeApplicationVersion ?? '')

export interface UpdateManifest {
  versionCode: number
  versionName: string
  apkUrl: string
  sha256: string
  size: number
  notes: string
  force?: boolean
  publishedAt: number
  /** 同一版本的其他备用下载地址（如同时上传到别的托管）。 */
  altUrls?: string[]
}

export interface UpdateCheckResult {
  currentVersionName: string
  currentVersionCode: number
  latest: UpdateManifest | null
  available: boolean
  /** repo = 仓库静态清单 announcements/update.json；github = GitHub Releases API 兜底；test = 测试版 */
  source: 'repo' | 'github' | 'test'
}

function currentVersionCode(): number {
  const raw = Application.nativeBuildVersion
  const parsed = raw ? Number.parseInt(raw, 10) : NaN
  return Number.isFinite(parsed) ? parsed : 1
}

export function currentAppVersion(): { name: string; code: number } {
  return {
    name: Application.nativeApplicationVersion ?? '1.0.0',
    code: currentVersionCode(),
  }
}

function compareVersionNames(candidate: string, current: string): number {
  const a = candidate.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0)
  const b = current.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0)
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

interface GithubRelease {
  tag_name?: string
  name?: string
  body?: string
  published_at?: string
  prerelease?: boolean
  draft?: boolean
  assets?: {
    name?: string
    size?: number
    browser_download_url?: string
    digest?: string
  }[]
}

function parseGithubRelease(release: GithubRelease): UpdateManifest | null {
  const versionName = String(release.tag_name ?? '')
    .replace(/^v/i, '')
    .trim()
  if (!versionName) return null
  const asset = (release.assets ?? []).find((item) => /\.apk$/i.test(item.name ?? ''))
  if (!asset?.browser_download_url) return null
  const rawBody = String(release.body ?? '')
  const notesMatch = rawBody.match(/##\s*更新内容\s*([\s\S]*?)(?:\n##\s|$)/i)
  const notes = (notesMatch ? notesMatch[1] : rawBody).trim()
  const codeMatch = rawBody.match(/versionCode\s*[:：]?\s*(\d+)/i)
  const parsedCode = codeMatch ? Number.parseInt(codeMatch[1], 10) : 0
  const shaMatch = rawBody.match(/SHA-?256[^0-9a-f]{0,8}([0-9a-f]{64})/i)
  const publishedAt = release.published_at ? Date.parse(release.published_at) : NaN
  return {
    versionCode: Number.isFinite(parsedCode) ? parsedCode : 0,
    versionName,
    apkUrl: asset.browser_download_url,
    sha256: String(asset.digest ?? '').replace(/^sha256:/i, '') || (shaMatch ? shaMatch[1] : ''),
    size: asset.size ?? 0,
    notes,
    force: /强制更新/.test(rawBody),
    publishedAt: Number.isFinite(publishedAt) ? publishedAt : Date.now(),
  }
}

function githubHeaders(): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'hugongtong-app',
    'Cache-Control': 'no-cache',
  }
}

async function fetchGithubLatest(): Promise<UpdateManifest | null> {
  const res = await fetch(GITHUB_LATEST_RELEASE_API, { headers: githubHeaders() })
  if (!res.ok) throw new Error(`GitHub 更新服务返回 ${res.status}`)
  const release = (await res.json()) as GithubRelease
  const manifest = parseGithubRelease(release)
  if (!manifest) throw new Error('GitHub 发布信息不完整')
  return manifest
}

/** 测试版更新兜底：在 GitHub 仓库查找最新的预发布（tag 含 -test）。 */
async function fetchGithubTestLatest(): Promise<UpdateManifest | null> {
  const res = await fetch(GITHUB_RELEASES_API, { headers: githubHeaders() })
  if (!res.ok) throw new Error(`GitHub 测试更新服务返回 ${res.status}`)
  const releases = (await res.json()) as GithubRelease[]
  let best: UpdateManifest | null = null
  for (const release of releases) {
    if (release.draft || !release.prerelease) continue
    const tag = String(release.tag_name ?? '')
    if (!/-test\b/i.test(tag) && !/\btest\b/i.test(tag)) continue
    const manifest = parseGithubRelease(release)
    if (!manifest) continue
    if (
      !best ||
      manifest.versionCode > best.versionCode ||
      (manifest.versionCode === best.versionCode &&
        compareVersionNames(manifest.versionName, best.versionName) > 0)
    ) {
      best = manifest
    }
  }
  return best
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/** 静态版本清单的多条线路（均不经过 api.github.com 匿名配额，api contents 仅作最后兜底）。 */
function updateManifestSources(stamp: string): string[] {
  const rawUrl = `https://raw.githubusercontent.com/${GITHUB_REPO}/${UPDATE_MANIFEST_BRANCH}/${UPDATE_MANIFEST_PATH}?t=${stamp}`
  return [
    `https://gcore.jsdelivr.net/gh/${GITHUB_REPO}@${UPDATE_MANIFEST_BRANCH}/${UPDATE_MANIFEST_PATH}?t=${stamp}`,
    `https://fastly.jsdelivr.net/gh/${GITHUB_REPO}@${UPDATE_MANIFEST_BRANCH}/${UPDATE_MANIFEST_PATH}?t=${stamp}`,
    ...GITHUB_MIRROR_PREFIXES.map((prefix) => `${prefix}${rawUrl}`),
    rawUrl,
    `${GITHUB_API}/repos/${GITHUB_REPO}/contents/${UPDATE_MANIFEST_PATH}?ref=${UPDATE_MANIFEST_BRANCH}&t=${stamp}`,
  ]
}

async function readCachedUpdateManifest(channel: UpdateChannel): Promise<UpdateManifest | null> {
  try {
    const raw = await AsyncStorage.getItem(UPDATE_MANIFEST_CACHE_KEY)
    if (!raw) return null
    return pickUpdateManifest(JSON.parse(raw), channel)
  } catch {
    return null
  }
}

/**
 * 读取仓库里的静态版本清单 announcements/update.json（与公告相同的多源思路）。
 * 所有线路并行请求，取版本最高的一份；比本机缓存更旧的结果（CDN 未刷新）忽略；全部失败时用缓存。
 */
async function fetchUpdateManifestFromRepo(channel: UpdateChannel): Promise<UpdateManifest | null> {
  const cached = await readCachedUpdateManifest(channel)
  const stamp = String(Date.now())
  const settled = await Promise.allSettled(
    updateManifestSources(stamp).map(async (url) => {
      const res = await fetchWithTimeout(
        url,
        {
          headers: {
            Accept: 'application/vnd.github.raw+json',
            'User-Agent': 'hugongtong-app',
            'Cache-Control': 'no-cache',
          },
        },
        MANIFEST_TIMEOUT_MS,
      )
      if (!res.ok) throw new Error(`更新清单返回 ${res.status}`)
      const data: unknown = JSON.parse(await res.text())
      const manifest = pickUpdateManifest(data, channel)
      if (!manifest) throw new Error('更新清单缺少当前通道')
      return { data, manifest }
    }),
  )
  const usable: { data: unknown; manifest: ParsedUpdateManifest }[] = []
  for (const item of settled) {
    if (item.status === 'fulfilled') usable.push(item.value)
  }
  if (usable.length === 0) return cached
  usable.sort((a, b) => compareManifests(b.manifest, a.manifest))
  const best = usable[0]
  // CDN 缓存未刷新时可能返回比本机已见过的更旧的清单，忽略它
  if (
    cached &&
    cached.versionCode > 0 &&
    best.manifest.versionCode > 0 &&
    best.manifest.versionCode < cached.versionCode
  ) {
    return cached
  }
  await AsyncStorage.setItem(UPDATE_MANIFEST_CACHE_KEY, JSON.stringify(best.data)).catch(
    () => undefined,
  )
  return best.manifest
}

function isNewer(latest: UpdateManifest, current: { name: string; code: number }): boolean {
  if (latest.versionCode > 0) return latest.versionCode > current.code
  return compareVersionNames(latest.versionName, current.name) > 0
}

function compareManifests(a: UpdateManifest, b: UpdateManifest): number {
  if (a.versionCode > 0 && b.versionCode > 0 && a.versionCode !== b.versionCode) {
    return b.versionCode - a.versionCode
  }
  return compareVersionNames(b.versionName, a.versionName)
}

/**
 * 检查更新：
 * - 优先读取仓库静态清单 announcements/update.json（不走 GitHub API 配额）；
 * - 清单全部线路都取不到时，正式版退回 GitHub Releases API，测试版退回 GitHub 预发布列表；
 * - 测试版优先读清单里的 test 字段。
 */
export async function checkForUpdate(): Promise<UpdateCheckResult> {
  const current = currentAppVersion()
  if (IS_TEST_BUILD) {
    let latest: UpdateManifest | null = null
    try {
      latest = await fetchUpdateManifestFromRepo('test')
    } catch {
      latest = null
    }
    if (!latest) latest = await fetchGithubTestLatest()
    if (!latest) {
      return {
        currentVersionName: current.name,
        currentVersionCode: current.code,
        latest: null,
        available: false,
        source: 'test',
      }
    }
    const available = isNewer(latest, current)
    return {
      currentVersionName: current.name,
      currentVersionCode: current.code,
      latest: available
        ? { ...latest, versionCode: latest.versionCode > 0 ? latest.versionCode : current.code + 1 }
        : null,
      available,
      source: 'test',
    }
  }

  let latest: UpdateManifest | null = null
  let source: 'repo' | 'github' = 'repo'
  try {
    latest = await fetchUpdateManifestFromRepo('stable')
  } catch {
    latest = null
  }
  if (!latest) {
    latest = await fetchGithubLatest()
    if (!latest) throw new Error('检查更新失败')
    source = 'github'
  }
  const available = isNewer(latest, current)
  return {
    currentVersionName: current.name,
    currentVersionCode: current.code,
    latest: available
      ? { ...latest, versionCode: latest.versionCode > 0 ? latest.versionCode : current.code + 1 }
      : null,
    available,
    source,
  }
}

function expandUrlCandidates(url: string): string[] {
  if (/^https:\/\/github\.com\//i.test(url)) {
    return [...GITHUB_MIRROR_PREFIXES.map((prefix) => `${prefix}${url}`), url]
  }
  return [url]
}

function buildDownloadCandidates(manifest: UpdateManifest): string[] {
  const urls = [manifest.apkUrl, ...(manifest.altUrls ?? [])]
  const seen = new Set<string>()
  const candidates: string[] = []
  for (const url of urls) {
    if (!url) continue
    for (const candidate of expandUrlCandidates(url)) {
      if (seen.has(candidate)) continue
      seen.add(candidate)
      candidates.push(candidate)
    }
  }
  return candidates
}

/** 测速：每个候选地址拉取前 128KB，估算速度后按快慢排序；不支持 Range 或失败的排后面。 */
async function probeCandidateSpeed(url: string): Promise<number> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)
  const startedAt = Date.now()
  try {
    const res = await fetch(url, {
      headers: {
        Range: 'bytes=0-131071',
        'User-Agent': 'hugongtong-app',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    })
    if (res.status !== 206) return -1
    const buffer = await res.arrayBuffer()
    const elapsed = Math.max(80, Date.now() - startedAt)
    if (buffer.byteLength <= 0) return -1
    return (buffer.byteLength / elapsed) * 1000
  } catch {
    return -1
  } finally {
    clearTimeout(timer)
  }
}

async function orderCandidatesBySpeed(candidates: string[]): Promise<string[]> {
  if (candidates.length <= 1) return candidates
  const probed = await Promise.all(
    candidates.map(async (url, index) => ({ url, index, speed: await probeCandidateSpeed(url) })),
  )
  return probed
    .sort((a, b) => {
      if (a.speed === b.speed) return a.index - b.index
      if (a.speed < 0) return 1
      if (b.speed < 0) return -1
      return b.speed - a.speed
    })
    .map((item) => item.url)
}

interface NativeMultiStatus {
  status?: number
  downloaded?: number
  total?: number
  error?: string
  path?: string
}

interface NativeMultiDownloader {
  startMulti(url: string, fileName: string, sha256: string, threads: number): Promise<number>
  statusMulti(fileName: string): Promise<NativeMultiStatus | null>
  cancelMulti(fileName: string): Promise<boolean>
}

function nativeDownloader(): NativeMultiDownloader | null {
  if (Platform.OS !== 'android') return null
  const mod = (NativeModules as Record<string, unknown>).HgtDownloadManager as
    | NativeMultiDownloader
    | undefined
  return mod ?? null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 原生多线程分段下载：Range 并发、断点续传、失败重试；
 * 速度过慢或连接失败时取消当前线路（保留分段进度）并尝试下一个候选地址。
 */
async function downloadWithNativeMulti(
  manifest: UpdateManifest,
  onProgress: ((percent: number) => void) | undefined,
  candidates: string[],
  dm: NativeMultiDownloader,
): Promise<string> {
  const fileName = `hugongtong-${manifest.versionCode}.apk`
  let lastError: unknown = null
  for (let index = 0; index < candidates.length; index += 1) {
    const source = candidates[index]
    try {
      await dm.cancelMulti(fileName).catch(() => false)
      await dm.startMulti(source, fileName, manifest.sha256 || '', MULTI_THREADS)
      onProgress?.(1)
      const startedAt = Date.now()
      let lastDownloaded = 0
      let lastProgressAt = Date.now()
      while (true) {
        await sleep(500)
        const st = await dm.statusMulti(fileName)
        if (!st) throw new Error('下载任务不存在')
        const status = Number(st.status ?? 0)
        const downloaded = Number(st.downloaded ?? 0)
        const total = Number(st.total ?? 0)
        if (downloaded > lastDownloaded) {
          lastDownloaded = downloaded
          lastProgressAt = Date.now()
        }
        if (total > 0) {
          onProgress?.(Math.min(99, Math.max(1, Math.round((downloaded / total) * 100))))
        }
        if (status === 8) {
          onProgress?.(100)
          if (!st.path) throw new Error('下载文件不存在')
          return `file://${st.path}`
        }
        if (status === 16) throw new Error(String(st.error || '更新下载失败'))
        if (status === 0 || status === 4) throw new Error('下载任务已取消')
        const now = Date.now()
        const elapsed = now - startedAt
        const speed = downloaded / Math.max(0.5, elapsed / 1000)
        const hasNext = index < candidates.length - 1
        if (hasNext && elapsed > 10000 && speed < SLOW_SPEED_BPS) {
          throw new Error('当前线路速度过慢，正在切换下一线路')
        }
        if (!hasNext && !IS_TEST_BUILD && elapsed > 15000 && speed < VERY_SLOW_SPEED_BPS) {
          throw new Error('当前通道速度过慢，正在尝试备用通道')
        }
        if (now - lastProgressAt > 30000) throw new Error('下载超时')
      }
    } catch (err) {
      lastError = err
      await dm.cancelMulti(fileName).catch(() => false)
      if (index === candidates.length - 1) break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('更新下载失败')
}

async function downloadWithFileSystem(
  manifest: UpdateManifest,
  onProgress: ((percent: number) => void) | undefined,
  candidates: string[],
): Promise<string> {
  const directory = `${FileSystem.cacheDirectory}updates/`
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true })
  clearCachedUpdateApks()
  const target = `${directory}hugongtong-${manifest.versionCode}.apk`

  let lastError: unknown = null
  for (let index = 0; index < candidates.length; index += 1) {
    const source = candidates[index]
    let result: FileSystem.FileSystemDownloadResult | undefined
    try {
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined)
      onProgress?.(0)
      const download = FileSystem.createDownloadResumable(
        source,
        target,
        {},
        (progress) => {
          const total = progress.totalBytesExpectedToWrite
          if (total > 0) {
            onProgress?.(Math.min(99, Math.round((progress.totalBytesWritten / total) * 100)))
          }
        },
      )
      result = await download.downloadAsync()
      if (!result) throw new Error('更新下载失败')
      onProgress?.(100)
      if (manifest.sha256) {
        const valid = await verifySha256(result.uri, manifest.sha256)
        if (!valid) throw new Error('安装包校验失败，请重新下载')
      }
      return result.uri
    } catch (err) {
      lastError = err
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined)
      if (index === candidates.length - 1) break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('更新下载失败')
}

async function tryDownload(
  manifest: UpdateManifest,
  onProgress: ((percent: number) => void) | undefined,
  candidates: string[],
): Promise<string> {
  const dm = nativeDownloader()
  if (dm) return downloadWithNativeMulti(manifest, onProgress, candidates, dm)
  return downloadWithFileSystem(manifest, onProgress, candidates)
}

async function fetchAlternateManifests(manifest: UpdateManifest): Promise<UpdateManifest[]> {
  const settled = await Promise.allSettled([
    fetchUpdateManifestFromRepo('stable'),
    fetchGithubLatest(),
  ])
  const result: UpdateManifest[] = []
  for (const item of settled) {
    if (item.status !== 'fulfilled' || !item.value) continue
    const candidate = item.value
    const code = candidate.versionCode
    const newerOrSame =
      code > 0 && manifest.versionCode > 0
        ? code >= manifest.versionCode
        : compareVersionNames(candidate.versionName, manifest.versionName) >= 0
    if (newerOrSame) {
      result.push({
        ...candidate,
        versionCode: code > 0 ? code : manifest.versionCode,
      })
    }
  }
  return result
}

export async function downloadUpdate(
  manifest: UpdateManifest,
  onProgress?: (percent: number) => void,
): Promise<string> {
  if (Platform.OS !== 'android') {
    throw new Error('应用内安装更新仅支持 Android')
  }
  const dm = nativeDownloader()
  const seen = new Set<string>()
  const primaryCandidates = (await orderCandidatesBySpeed(buildDownloadCandidates(manifest))).filter(
    (url) => {
      if (seen.has(url)) return false
      seen.add(url)
      return true
    },
  )
  let primaryError: unknown = null
  try {
    return await tryDownload(manifest, onProgress, primaryCandidates)
  } catch (err) {
    primaryError = err
  }

  let lastError: unknown = primaryError

  // 正式版：当前版本所有线路失败或过慢时，临时尝试另一通道同版本/更新版本的安装包。
  if (!IS_TEST_BUILD) {
    try {
      const alternates = await fetchAlternateManifests(manifest)
      for (const alt of alternates) {
        const altCandidates = buildDownloadCandidates(alt).filter((url) => !seen.has(url))
        if (altCandidates.length === 0) continue
        altCandidates.forEach((url) => seen.add(url))
        try {
          return await tryDownload(alt, onProgress, await orderCandidatesBySpeed(altCandidates))
        } catch (err) {
          lastError = err
        }
      }
    } catch (err) {
      lastError = err
    }
  }

  // 原生多线程全部失败时，退回应用内单线程下载做最后兜底。
  if (dm) {
    try {
      return await downloadWithFileSystem(manifest, onProgress, primaryCandidates)
    } catch (err) {
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('更新下载失败')
}

async function verifySha256(fileUri: string, expected: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(fileUri)
  if (!info.exists) return false
  const hash = sha256.create()
  const chunkSize = 2 * 1024 * 1024
  let position = 0
  while (position < info.size) {
    const length = Math.min(chunkSize, info.size - position)
    const base64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
      position,
      length,
    })
    hash.update(toByteArray(base64))
    position += length
  }
  return hash.hex().toLowerCase() === expected.toLowerCase()
}

export async function installUpdate(fileUri: string): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('应用内安装更新仅支持 Android')
  }
  const contentUri = await FileSystem.getContentUriAsync(fileUri)
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 1,
    extra: {},
  })
}
