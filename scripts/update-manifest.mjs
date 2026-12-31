/**
 * 根据 APK 自动生成/更新仓库里的静态版本清单 announcements/update.json。
 *
 * 用法（在仓库根目录执行）：
 *   node scripts/update-manifest.mjs --apk dist/hugongtong-1.1.1.apk \
 *     --version 1.1.1 --code 38 --tag v1.1.1 --notes-file notes.txt
 *
 * 不传的字段会尽量从 app.json / app.json 的 android.versionCode 推断：
 *   - --version 默认 app.json 的 expo.version
 *   - --code    默认 app.json 的 android.versionCode
 *   - --tag     默认 v<version>
 *   - --channel 默认：version 含 -test 时为 test，否则 stable
 *   - --apk-url 默认 https://github.com/Hiroshi2233/hugongtong/releases/download/<tag>/<apk 文件名>
 *   - --notes   或 --notes-file（纯文本 / Markdown 列表，原样写入 notes）
 *   - --force   写入 force: true（强制更新）
 *   - --published-at 默认当前时间（毫秒时间戳，或 ISO 字符串）
 *
 * 注意：先把 APK 上传到 GitHub Release，再运行本脚本并提交 push，
 * 否则客户端会拿到尚未上传的下载地址。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = 'Hiroshi2233/hugongtong'
const MANIFEST_PATH = resolve(root, 'announcements', 'update.json')

function parseArgs(argv) {
  const args = {}
  const flags = new Set(['force'])
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    if (flags.has(key)) {
      args[key] = true
      continue
    }
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`参数 --${key} 缺少值`)
    }
    args[key] = value
    i += 1
  }
  return args
}

function usage() {
  console.log(
    [
      '用法: node scripts/update-manifest.mjs --apk <文件> [--version x.y.z] [--code N] [--tag vX.Y.Z]',
      '       [--channel stable|test] [--apk-url URL] [--notes 文本 | --notes-file 文件] [--force]',
      '       [--published-at 毫秒时间戳或ISO时间]',
    ].join('\n'),
  )
}

function sha256File(file) {
  const hash = createHash('sha256')
  hash.update(readFileSync(file))
  return hash.digest('hex')
}

const args = parseArgs(process.argv.slice(2))
if (args.help) {
  usage()
  process.exit(0)
}

const appJson = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8'))
let apkPath = args.apk ? resolve(root, args.apk) : resolve(root, 'dist', `hugongtong-${appJson.expo.version}.apk`)
let sha256 = String(args.sha256 ?? '').trim().toLowerCase()
let size = Number(args.size ?? 0)
if (args.apk || !sha256 || !size) {
  if (!existsSync(apkPath)) {
    console.error(`找不到 APK：${apkPath}（如果 APK 不在本机，可传 --apk-url 与 --sha256、--size）`)
    process.exit(1)
  }
  if (!sha256) sha256 = sha256File(apkPath)
  if (!size) size = statSync(apkPath).size
}
if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('--sha256 必须是 64 位十六进制')
if (!Number.isFinite(size) || size <= 0) throw new Error('--size 必须是正数')

const versionName = String(args.version ?? appJson.expo.version).trim()
const versionCode = Number(args.code ?? appJson.expo.android?.versionCode ?? 0)
if (!versionName) throw new Error('缺少 versionName')
if (!Number.isFinite(versionCode) || versionCode <= 0) throw new Error('缺少有效的 versionCode')
const channel = String(args.channel ?? (/-test/.test(versionName) ? 'test' : 'stable')).trim()
if (channel !== 'stable' && channel !== 'test') throw new Error('--channel 只能是 stable 或 test')
const tag = String(args.tag ?? `v${versionName}`).trim()
const assetName = basename(apkPath)
const apkUrl = String(args['apk-url'] ?? `https://github.com/${REPO}/releases/download/${tag}/${assetName}`).trim()

let notes = ''
if (args['notes-file']) {
  notes = readFileSync(resolve(root, args['notes-file']), 'utf8').replace(/\r\n/g, '\n').trim()
} else if (args.notes !== undefined) {
  notes = String(args.notes).replace(/\r\n/g, '\n').trim()
}

let publishedAt = Date.now()
if (args['published-at'] !== undefined) {
  const parsed = /^\d+$/.test(args['published-at'])
    ? Number(args['published-at'])
    : Date.parse(args['published-at'])
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error('--published-at 不是有效时间')
  publishedAt = parsed
}

const entry = {
  versionCode,
  versionName,
  apkUrl,
  sha256,
  size,
  notes,
  force: args.force === true,
  publishedAt,
}

let doc = { schema: 1 }
if (existsSync(MANIFEST_PATH)) {
  try {
    const existing = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    if (existing && typeof existing === 'object') doc = existing
  } catch {
    console.error('现有 announcements/update.json 不是有效 JSON，覆盖重写')
  }
}
doc.schema = 1
doc[channel] = entry
// 保持字段顺序：schema、stable、test
const ordered = { schema: 1 }
if (doc.stable) ordered.stable = doc.stable
if (doc.test) ordered.test = doc.test

writeFileSync(MANIFEST_PATH, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8')
console.log(`已更新 ${MANIFEST_PATH}`)
console.log(
  JSON.stringify(
    {
      channel,
      versionName,
      versionCode,
      apkUrl,
      sha256: entry.sha256,
      size: entry.size,
      publishedAt: new Date(publishedAt).toISOString(),
    },
    null,
    2,
  ),
)
