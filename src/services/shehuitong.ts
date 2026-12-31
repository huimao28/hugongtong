import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import { cookieFetch, type CookieJar } from './cookieFetch'
import { SHEHUITONG_WX_APPID, SHEHUITONG_WX_VERSION } from '../config'

export const SHEHUITONG_BASE = 'https://88wise.com/api/userApp'

const SESSION_KEY = 'hgt.shehuitong.session.v1'
const TIMEOUT_MS = 15000

/** 发送验证码与登录之间共享的临时 Cookie（部分 Cookie 由 smscode 响应下发）。 */
let pendingAuthCookies: CookieJar = {}

const DIAG_KEY = 'hgt.shehuitong.diag.v1'
// 登录通道（参考官方小程序的请求格式）：
// 1. 微信小程序（LoginCtrl.Env() === 'weixin'）：/register/weixin/smscode、/register/weixin/useSMSCode
// 2. easy oauth（仅 WeixinMP 等宿主使用）：/register/oauth/getSMSCode、/register/oauth/useSMSCode（Type=3）
// 3. 官方 App：/register/app/smscode、/register/app/useSMSCode
// 查证：App 通道登录后 select(685, 0) 一直回 code 12 未知登录；小程序通道账号才有钱包，所以优先走小程序通道。
const SHE_OAUTH_TYPE_WEIXIN = 3
type LoginFlow = 'weixin' | 'oauth-weixin' | 'app'
let activeLoginFlow: LoginFlow = 'weixin'
const SHE_HEADER_MODE = '官方最小头：仅 Cookie/Accept，不带 Origin/Referer/Authorization/Token'

// 微信小程序 wx.request 会自动带 Referer: https://servicewechat.com/{appid}/{version}/page-frame.html
// 和微信 UA；微信通道的 oauth 接口很可能靠它们确认「来自小程序」。
// AppID 与版本号通过环境变量注入（EXPO_PUBLIC_SHEHUITONG_WX_APPID / _VERSION），不写进仓库。
const WECHAT_HEADERS: Record<string, string> = {
  'Accept': '*/*',
  ...(SHEHUITONG_WX_APPID
    ? { 'Referer': `https://servicewechat.com/${SHEHUITONG_WX_APPID}/${SHEHUITONG_WX_VERSION}/page-frame.html` }
    : {}),
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF UnifiedPCWindowsWechat(0xf2540e18) XWEB/14109',
}

/** 登录链路的关键诊断信息（只存字段名 / 消息，不存 Cookie 值、手机号、验证码）。 */
interface ShehuitongDiagState {
  at: number
  loginCode: number | null
  loginKeys: string[]
  loginDataKeys: string[]
  cookiesAfterSms: string[]
  cookiesAfterLogin: string[]
  tokenFound: boolean
  restoredPending: boolean
  bindingRetried: boolean
  headerMode: string
  loginFlow: string
  flowNote: string
  steps: string[]
  userKeys: string[]
  originSite: number
  originPurse: number
  cookieShape: string
  bindingError?: string
  bindingStep?: string
  failure?: { path: string; http: number; code: number | null; message: string; body: string }
}

function freshDiagState(): ShehuitongDiagState {
  return {
    at: 0,
    loginCode: null,
    loginKeys: [],
    loginDataKeys: [],
    cookiesAfterSms: [],
    cookiesAfterLogin: [],
    tokenFound: false,
    restoredPending: false,
    bindingRetried: false,
    headerMode: SHE_HEADER_MODE,
    loginFlow: '',
    flowNote: '',
    steps: [],
    userKeys: [],
    originSite: 0,
    originPurse: 0,
    cookieShape: '',
  }
}

let diagState: ShehuitongDiagState = freshDiagState()
let diagPrevText = ''

type SelectBodyMode = 'default' | 'json' | 'empty' | 'form' | 'get'
const SELECT_MODE_KEY = 'hgt.shehuitong.selectMode.v1'
let selectBodyMode: SelectBodyMode = 'default'
let selectProbeDone = false
let siteApisProbed = false

function selectRequestInit(
  mode: SelectBodyMode,
  allowCodes: number[],
): { method: 'GET' | 'POST'; options: SheRequestOptions } {
  if (mode === 'json') {
    return { method: 'POST', options: { rawBody: '{}', contentType: 'application/json', allowCodes } }
  }
  if (mode === 'empty') {
    return { method: 'POST', options: { rawBody: '', contentType: null, allowCodes } }
  }
  if (mode === 'form') {
    return {
      method: 'POST',
      options: { rawBody: '', contentType: 'application/x-www-form-urlencoded', allowCodes },
    }
  }
  if (mode === 'get') return { method: 'GET', options: { allowCodes } }
  return { method: 'POST', options: { body: {}, allowCodes } }
}

/** select 被拒（code 12）时探测站点级接口与解绑状态，判断是全部站点级接口都鉴权失败还是只有 select 被拒 */
async function probeSiteApis(session: ShehuitongSession, siteId: number) {
  if (siteApisProbed) return
  siteApisProbed = true
  const firstCookie = Object.values(session.cookies)[0] ?? ''
  recordDiagStep(
    `[探针] Cookie 形态: ${firstCookie ? cookieShapeNote(firstCookie) : '空'} 字段=${Object.keys(session.cookies).join(',')}`,
  )
  recordDiagStep(
    `[探针] User ID=${session.user?.id ?? 0} OriginSiteID=${session.user?.originSiteId ?? 0} OriginPurseNum=${session.user?.originPurseNum ?? 0}`,
  )
  const clone = (): ShehuitongSession => ({ ...session, cookies: { ...session.cookies } })
  const probe = async (
    label: string,
    method: 'GET' | 'POST',
    path: string,
    options: SheRequestOptions = {},
  ) => {
    try {
      const res = await sheRequest(clone(), method, path, options)
      const dataObj = asRecord(res.data)
      const keys = Object.keys(dataObj).slice(0, 8).join(',')
      const nums = ['Num', 'ID', 'SiteID', 'Serial', 'PurseNum', 'PurseID']
        .filter((k) => typeof dataObj[k] === 'number' || typeof dataObj[k] === 'string')
        .map((k) => `${k}=${String(dataObj[k]).slice(0, 24)}`)
        .join(' ')
      recordDiagStep(
        `[探针] ${label} → code=${res.code}${keys ? ` data=${keys}` : ''}${nums ? ` ${nums}` : ''}`,
      )
    } catch (err) {
      recordDiagStep(
        `[探针] ${label} 失败: ${err instanceof ShehuitongError ? `${err.code ?? '-'} ${err.message}` : '未知错误'}`,
      )
    }
  }
  await probe(`GET site config AppPurse`, 'GET', `/site/${siteId}.wise/config/1.wise`, {
    allowCodes: [0, 11, 12],
  })
  await probe(`GET site config Cashier`, 'GET', `/site/${siteId}.wise/config/0.wise`, {
    allowCodes: [0, 11, 12],
  })
  await probe(
    `POST purse/isExistUnBind`,
    'POST',
    `/site/${siteId}.wise/purse/isExistUnBind`,
    { body: { Way: 1 }, allowCodes: [0, 1, 11, 12] },
  )
  await probe(`GET purse/selected/getPurseInfo`, 'GET', '/purse/selected/getPurseInfo', {
    allowCodes: [0, 11, 12],
  })
  // 小程序「已绑定钱包」页用 GET /purse/selected/family/list（项含 Num/Name/Remark）
  try {
    const res = await sheRequest(clone(), 'GET', '/purse/selected/family/list', {
      allowCodes: [0, 1, 11, 12],
    })
    const arr = Array.isArray(res.data) ? res.data : []
    const nums = arr
      .map((it) => asRecord(it).Num)
      .filter((v) => typeof v === 'number' || typeof v === 'string')
    const shape = arr.length > 0 ? Object.keys(asRecord(arr[0])).slice(0, 8).join(',') : ''
    recordDiagStep(
      `[探针] GET family/list → code=${res.code} 数量=${arr.length}${nums.length ? ` Nums=${nums.join(',')}` : ''}${shape ? ` 字段=${shape}` : ''}`,
    )
  } catch (err) {
    recordDiagStep(
      `[探针] GET family/list 失败: ${err instanceof ShehuitongError ? `${err.code ?? '-'} ${err.message}` : '未知错误'}`,
    )
  }
}

/** 默认 select 请求形态被拒（code 12）时，依次尝试 JSON 无 charset / 空 body / 表单 / GET */
async function probeSelectVariants(session: ShehuitongSession, siteId: number, purseNum: number) {
  if (selectProbeDone) return
  selectProbeDone = true
  const path = `/site/${siteId}.wise/purse/${purseNum}.wise/select`
  for (const mode of ['json', 'empty', 'form', 'get'] as const) {
    const probeSession: ShehuitongSession = { ...session, cookies: { ...session.cookies } }
    const { method, options } = selectRequestInit(mode, [0, 11, 12])
    try {
      const res = await sheRequest(probeSession, method, path, options)
      recordDiagStep(`[变体] select(${mode}) → code=${res.code}`)
      if (res.code === 0 || res.code === 11) {
        selectBodyMode = mode
        AsyncStorage.setItem(SELECT_MODE_KEY, mode).catch(() => undefined)
        recordDiagStep(`[变体] select 采用请求形态: ${mode}`)
        return
      }
    } catch (err) {
      recordDiagStep(
        `[变体] select(${mode}) 失败: ${err instanceof ShehuitongError ? `${err.code ?? '-'} ${err.message}` : '未知错误'}`,
      )
    }
  }
}
function timeTag(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function recordDiagStep(line: string) {
  if (!diagState.at) diagState.at = Date.now()
  diagState.steps.push(`${timeTag()} ${line}`)
  if (diagState.steps.length > 26) {
    diagState.steps.splice(0, diagState.steps.length - 26)
  }
  persistDiag()
}

function persistDiag() {
  const text = getShehuitongDiagnosticsText()
  AsyncStorage.setItem(DIAG_KEY, text).catch(() => undefined)
}

/** 供「复制诊断信息」按钮使用，方便定位「未知登录」是 token / Cookie / 请求头哪一环。 */
export function getShehuitongDiagnosticsText(): string {
  const d = diagState
  if (!d.at) return ''
  const lines = [
    '[湖工通 · 社慧通诊断]',
    `时间: ${new Date(d.at).toLocaleString('zh-CN')}`,
    `请求头: ${d.headerMode}`,
    `登录通道: ${d.loginFlow || '-'}`,
    `通道记录: ${d.flowNote || '-'}`,
    `useSMSCode: code=${d.loginCode ?? '-'}`,
    `响应字段: ${d.loginKeys.join(', ') || '-'}`,
    `data 字段: ${d.loginDataKeys.join(', ') || '-'}`,
    `验证码步骤后 Cookie 名: ${d.cookiesAfterSms.join(', ') || '(空)'}`,
    `登录后 Cookie 名: ${d.cookiesAfterLogin.join(', ') || '(空)'}`,
    `User 字段名: ${d.userKeys.join(', ') || '-'}`,
    `默认网点/钱包: site=${d.originSite} purse=${d.originPurse}`,
    `登录 Cookie 形态: ${d.cookieShape || '-'}`,
    `token 字段: ${d.tokenFound ? '有' : '未发现'}`,
    `验证码 Cookie 来自本地缓存: ${d.restoredPending ? '是' : '否'}`,
    `登录后补全请求重试过: ${d.bindingRetried ? '是' : '否'}`,
    `绑定失败步骤: ${d.bindingStep ?? '-'}`,
    `绑定失败原因: ${d.bindingError ?? '-'}`,
  ]
  if (d.failure) {
    lines.push(`首个失败请求: ${d.failure.path}`)
    lines.push(`HTTP ${d.failure.http} · code=${d.failure.code ?? '-'} · msg=${d.failure.message || '-'}`)
    lines.push(`响应: ${d.failure.body}`)
  }
  if (d.steps.length) {
    lines.push('请求记录:')
    for (const step of d.steps) lines.push(`  ${step}`)
  }
  if (diagPrevText && d.loginCode === null) {
    lines.push('', '—— 上次登录记录 ——')
    lines.push(...diagPrevText.split('\n').slice(0, 14))
  }
  return lines.join('\n')
}

export async function loadShehuitongDiagnostics(): Promise<string | null> {
  try {
    const text = (await AsyncStorage.getItem(DIAG_KEY)) || ''
    diagPrevText = text
    return text || null
  } catch {
    return null
  }
}

export class ShehuitongError extends Error {
  code?: string
  authInvalid: boolean
  /** 出错的接口路径，便于定位是哪一步被判成未登录 */
  step?: string
  constructor(message: string, code?: string, authInvalid = false, step?: string) {
    super(message)
    this.name = 'ShehuitongError'
    this.code = code
    this.authInvalid = authInvalid
    this.step = step
  }
}

export interface ShehuitongUser {
  id: number
  name: string
  originSiteId: number
  originPurseNum: number
}

export interface ShehuitongSite {
  id: number
  name: string
}

export interface ShehuitongPurse {
  siteId: number
  num: number
  name: string
  balance: number
  subsidy: number
}

export interface ShehuitongSession {
  phone: string
  cookies: CookieJar
  /** 登录响应里若返回了 token 类字段，随请求一起带上（服务端不认也无副作用） */
  token?: string
  /** 登录成功但补全网点/钱包失败时的原因（下次刷新可重试） */
  bindingError?: string
  bindingStep?: string
  user?: ShehuitongUser
  site?: ShehuitongSite | null
  purse?: ShehuitongPurse | null
}

export interface ShehuitongPos {
  id: number
  num: number
  name: string
  siteId: number
  modeId: number
  quoteNum: number
  active: boolean
  unactiveDesc: string
}

export interface ShehuitongQuoteOption {
  index: number
  name: string
  price: number
  qty: number
  raw: Record<string, unknown>
}

export interface ShehuitongQuote {
  sceneId: number
  sceneName: string
  active: boolean
  notice: string
  price: number
  qty: number
  options: ShehuitongQuoteOption[]
}

export interface ShehuitongWashAddon {
  index: number
  name: string
  desc: string
  price: number
  qty: number
  raw: Record<string, unknown>
}

export interface ShehuitongWashGroup {
  type: string
  name: string
  options: ShehuitongWashAddon[]
}

export interface ShehuitongWashRelation {
  modelType: number
  groups: ShehuitongWashGroup[]
}

export interface ShehuitongWashSelection {
  detergent?: { index: number; raw: Record<string, unknown> } | null
  disinfectant?: { index: number; raw: Record<string, unknown> } | null
  freeClean?: boolean
}

export interface ShehuitongOrderLineStatus {
  orderSerial: string
  posId: number
  startStatus: boolean
  stopStatus: boolean
}

export type ShehuitongOrderAct = 2 | 3 | 4

export interface ShehuitongOrder {
  serial: string
  stateId: number
  stateName: string
  tradeStatusName: string
  quote: number
  actualPay: number
  actualPayRefund: number
  posId: number
  posName: string
  sceneId: number
  sceneName: string
  createDate: string
  usedTime: number
  usedUnit: number
  fetchedAt: number
}

const ORDER_STATE_LABELS: Record<number, string> = {
  0: '已完成',
  1: '已取消',
  2: '等待启动',
  3: '使用中',
  4: '完成待支付',
  5: '等待预约',
  6: '预约停止',
  7: '预约取消',
  8: '预约使用中',
}

export function shehuitongOrderStateLabel(stateId: number): string {
  return ORDER_STATE_LABELS[stateId] ?? '未知状态'
}

export function shehuitongOrderActive(stateId: number): boolean {
  return [2, 3, 5, 6, 7, 8].includes(stateId)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function pickString(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return ''
}

function pickNumber(obj: Record<string, unknown>, ...keys: string[]): number {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return 0
}

function pickInt(obj: Record<string, unknown>, ...keys: string[]): number {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number.parseInt(value, 10)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return 0
}

function parseUser(raw: unknown): ShehuitongUser {
  const row = asRecord(raw)
  return {
    id: pickInt(row, 'ID', 'id'),
    name: pickString(row, 'Name', 'name'),
    originSiteId: pickInt(row, 'OriginSiteID', 'OriginSiteId', 'originSiteId', 'originSiteID'),
    originPurseNum: pickInt(row, 'OriginPurseNum', 'originPurseNum', 'OriginPurseID'),
  }
}

function parseSite(raw: unknown): ShehuitongSite | null {
  const row = asRecord(raw)
  const nested = asRecord(row.Site ?? row.site)
  const id = pickInt(row, 'ID', 'id', 'SiteID', 'siteId') || pickInt(nested, 'ID', 'id', 'SiteID', 'siteId')
  if (!id) return null
  const name =
    pickString(row, 'Name', 'name') || pickString(nested, 'Name', 'name') || `网点 ${id}`
  return { id, name }
}

function parsePurse(raw: unknown, fallback?: ShehuitongPurse | null): ShehuitongPurse | null {
  const source = asRecord(raw)
  const nested = asRecord(
    source.Purse ??
      source.purse ??
      source.SitePurse ??
      source.sitePurse ??
      source.SelectedPurse ??
      source.selectedPurse,
  )
  const row = Object.keys(nested).length ? nested : source
  const num = pickInt(row, 'Num', 'num', 'PurseNum', 'purseNum', 'PurseID', 'purseId')
  const siteId = pickInt(row, 'SiteID', 'SiteId', 'siteId', 'siteID')
  const balanceRaw = row.Balance ?? row.balance
  const hasAny =
    num || siteId || pickString(row, 'Name', 'name') || balanceRaw !== undefined
  // 钱包必须同时有网点 ID 和钱包号才算「已选中钱包」，否则忽略（避免把登录响应里的杂物当成钱包）
  if (!hasAny || !(num > 0 && siteId > 0)) return fallback ?? null
  return {
    siteId: siteId || fallback?.siteId || 0,
    num: num || fallback?.num || 0,
    name: pickString(row, 'Name', 'name') || fallback?.name || '社慧通钱包',
    balance: pickNumber(row, 'Balance', 'balance'),
    subsidy: pickNumber(row, 'Subsidy', 'subsidy'),
  }
}

/** 服务端布尔值可能是 true/false、1/0、"1"/"0"、"true"/"false"：只有明确的真值才算真 */
function readFlag(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  const text = String(value).trim().toLowerCase()
  if (text === '1' || text === 'true' || text === 'yes') return true
  if (text === '0' || text === 'false' || text === 'no') return false
  return fallback
}

function parsePos(raw: unknown, siteId: number): ShehuitongPos | null {
  const row = asRecord(raw)
  const id = pickInt(row, 'ID', 'id')
  if (!id) return null
  const mode = asRecord(row.Mode ?? row.mode)
  const status = asRecord(row.Status ?? row.status)
  const activeRaw = row.Active ?? row.active
  return {
    id,
    num: pickInt(row, 'Num', 'num'),
    name: pickString(row, 'Name', 'name') || `设备 ${id}`,
    siteId: pickInt(row, 'SiteID', 'siteId') || siteId,
    modeId: pickInt(mode, 'ID', 'id'),
    quoteNum: pickInt(row, 'QuoteNum', 'quoteNum'),
    active: activeRaw === undefined ? true : Boolean(activeRaw),
    unactiveDesc: pickString(row, 'UnactiveDesc', 'unactiveDesc') || pickString(status, 'Name'),
  }
}

function parseWashRelation(raw: unknown): ShehuitongWashRelation {
  const data = asRecord(raw)
  const modelType = pickInt(data, 'ModelType')
  const groups: ShehuitongWashGroup[] = []
  if (Array.isArray(data.WashOptions)) {
    data.WashOptions.forEach((groupRaw) => {
      const group = asRecord(groupRaw)
      const type = pickString(group, 'Type') || 'detergent'
      const name = type === 'detergent' ? '洗衣液' : type === 'disinfectant' ? '除菌液' : type
      const options: ShehuitongWashAddon[] = []
      if (Array.isArray(group.Options)) {
        group.Options.forEach((item, arrayIndex) => {
          const row = asRecord(item)
          const price = pickNumber(row, 'Price')
          const desc = pickString(row, 'Desc', 'Name') || `${price.toFixed(2)} 元`
          const qty =
            (modelType === 1 ? pickInt(row, 'SXBQty') : pickInt(row, 'SXGQty')) ||
            pickInt(row, 'Qty')
          options.push({
            index: arrayIndex,
            name: desc,
            desc,
            price,
            qty,
            raw: { ...row },
          })
        })
      }
      groups.push({ type, name, options })
    })
  }
  return { modelType, groups }
}

function parseOrder(raw: unknown, fallbackSerial = ''): ShehuitongOrder {
  const row = asRecord(raw)
  const stateRaw = row.State ?? row.state
  const stateRow = asRecord(stateRaw)
  let stateId = -1
  if (stateRow.ID !== undefined) stateId = pickInt(stateRow, 'ID')
  else if (typeof stateRaw === 'number') stateId = Math.trunc(stateRaw)
  else if (row.StateID !== undefined) stateId = pickInt(row, 'StateID')
  const stateName = pickString(stateRow, 'Name') || shehuitongOrderStateLabel(stateId)
  const tradeStatus = asRecord(row.TradeStatus ?? row.tradeStatus)
  const used = asRecord(row.Used ?? row.used)
  const pos = asRecord(row.Pos ?? row.pos)
  const scene = asRecord(row.Scene ?? row.scene)
  return {
    serial: pickString(row, 'Serial', 'serial') || fallbackSerial,
    stateId,
    stateName,
    tradeStatusName: pickString(tradeStatus, 'Name') || pickString(row, 'TradeStatusName'),
    quote: pickNumber(row, 'Quote', 'quote'),
    actualPay: pickNumber(row, 'ActualPay', 'actualPay'),
    actualPayRefund: pickNumber(row, 'ActualPayRefund', 'actualPayRefund'),
    posId: pickInt(pos, 'ID', 'id'),
    posName: pickString(pos, 'Name', 'name') || pickString(row, 'PosName'),
    sceneId: pickInt(scene, 'ID', 'id'),
    sceneName: pickString(scene, 'Name', 'name'),
    createDate: pickString(row, 'CreateDate', 'createDate'),
    usedTime: pickInt(used, 'UsedTime', 'usedTime'),
    usedUnit: pickInt(used, 'UsedUnit', 'usedUnit'),
    fetchedAt: Date.now(),
  }
}

export async function loadShehuitongSession(): Promise<ShehuitongSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ShehuitongSession>
    if (!parsed || typeof parsed.phone !== 'string' || !parsed.phone) return null
    const cookies = parsed.cookies && typeof parsed.cookies === 'object' ? (parsed.cookies as CookieJar) : {}
    if (!Object.keys(cookies).length) return null
    try {
      const savedMode = await AsyncStorage.getItem(SELECT_MODE_KEY)
      if (savedMode === 'json' || savedMode === 'empty' || savedMode === 'form' || savedMode === 'get') {
        selectBodyMode = savedMode
      }
    } catch {
      /* 忽略读取失败 */
    }
    return {
      phone: parsed.phone,
      cookies,
      token: typeof parsed.token === 'string' && parsed.token ? parsed.token : undefined,
      user: parsed.user,
      site: parsed.site ?? null,
      purse: parsed.purse ?? null,
    }
  } catch {
    return null
  }
}

export async function saveShehuitongSession(session: ShehuitongSession): Promise<void> {
  try {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session))
  } catch {
    /* 忽略安全存储失败，保留内存登录态 */
  }
}

export async function clearShehuitongSession(): Promise<void> {
  pendingAuthCookies = {}
  await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => undefined)
}

interface SheRequestOptions {
  query?: Record<string, string | number | undefined>
  body?: Record<string, unknown>
  allowCodes?: number[]
  /** 诊断用：完全替换默认请求头（仍会自动附加 Cookie 与 POST 的 Content-Type） */
  rawHeaders?: Record<string, string>
  /** 诊断用：直接发送这段原始 body（优先于 body） */
  rawBody?: string
  /** 诊断用：自定义 Content-Type；null 表示不发送 Content-Type */
  contentType?: string | null
}

function shortHash(text: string): string {
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** 只输出 Cookie 的名字、值长度和短哈希，不输出原值 */
function cookieFingerprint(jar?: CookieJar | null): string {
  const entries = Object.entries(jar ?? {}).filter(([name, value]) => name && value)
  if (!entries.length) return '空'
  return entries.map(([name, value]) => `${name}:${value.length}字#${shortHash(value)}`).join(' ')
}

/** 只看 Cookie 值的形态（是否 JWT / 编码符号等），不输出值本身 */
function cookieShapeNote(value: string): string {
  const segs = value.split('.')
  const isJwt = segs.length === 3 && segs.every((s) => /^[A-Za-z0-9_-]+$/.test(s))
  if (isJwt) {
    try {
      const b64 = segs[1].replace(/-/g, '+').replace(/_/g, '/')
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
      const json = JSON.parse(atob(padded)) as Record<string, unknown>
      return `JWT 段长=${segs.map((s) => s.length).join('/')} 载荷字段=${Object.keys(json).slice(0, 12).join(',')}`
    } catch {
      return `JWT 段长=${segs.map((s) => s.length).join('/')}`
    }
  }
  const flags = [
    /[=%]/.test(value) ? '含编码符号' : '',
    /^[0-9a-f]+$/i.test(value) ? 'hex' : '',
    /^[A-Za-z0-9+/=_-]+$/.test(value) ? 'base64类' : '',
    /\s/.test(value) ? '含空格' : '',
    /[^\x20-\x7e]/.test(value) ? '含非ASCII' : '',
  ].filter(Boolean)
  return `非JWT len=${value.length} ${flags.join(' ') || '普通文本'}`
}

/** 把一条 Set-Cookie 原始头脱敏成「名字:长度#哈希(属性名)」 */
function rawSetCookieSummary(raw: string): string {
  const parts = raw.split(';')
  const pair = (parts[0] ?? '').trim()
  const index = pair.indexOf('=')
  const name = index > 0 ? pair.slice(0, index).trim() : '?'
  const value = index > 0 ? pair.slice(index + 1).trim() : ''
  const attrs = parts
    .slice(1)
    .map((part) => part.trim().split('=')[0])
    .filter(Boolean)
    .slice(0, 5)
    .join(',')
  return `${name}:${value.length}字#${shortHash(value)}${attrs ? `(${attrs})` : ''}`
}

function buildQuery(query?: Record<string, string | number | undefined>): string {
  if (!query) return ''
  const parts: string[] = []
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue
    // 官方 App 的 query 序列化会丢掉空值（ea() 里过滤 0 与 ''），这里保持一致
    if (value === '' || value === 0) continue
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  }
  return parts.length ? `?${parts.join('&')}` : ''
}

async function sheRequest(
  session: ShehuitongSession | null,
  method: 'GET' | 'POST',
  path: string,
  options: SheRequestOptions = {},
): Promise<{ code: number; data: unknown; json: Record<string, unknown> }> {
  const url = `${SHEHUITONG_BASE}${path}${buildQuery(options.query)}`
  // 官方 App（uni-app）的普通请求只带 Cookie，不带 Origin / Referer / Authorization / Token。
  // 之前多发这些头（尤其是登录响应里误提取的 token），服务端会把请求判成「未知登录」。
  const headers: Record<string, string> =
    options.rawHeaders !== undefined
      ? { ...options.rawHeaders }
      : {
          'Accept': 'application/json, text/plain, */*',
          'Accept-Language': 'zh-CN',
        }
  const bodyText =
    options.rawBody !== undefined
      ? options.rawBody
      : options.body
        ? JSON.stringify(options.body)
        : undefined
  if (
    bodyText !== undefined &&
    options.contentType !== null &&
    !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')
  ) {
    headers['Content-Type'] = options.contentType ?? 'application/json;charset=UTF-8'
  }
  const beforeCookies = Object.keys(session?.cookies ?? {})
  const sentCookieNote = cookieFingerprint(session?.cookies)
  const rawSetCookies: string[] = []
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let httpStatus = 0
  let rawText = ''
  try {
    const { res } = await cookieFetch(
      url,
      {
        method,
        headers,
        body: bodyText,
        signal: controller.signal,
      },
      session?.cookies,
      (next) => {
        if (session) session.cookies = next
      },
      (raw) => {
        rawSetCookies.push(raw)
      },
    )
    const text = await res.text()
    httpStatus = res.status
    rawText = text
    const trimmed = text.trim()
    const cookieDone = Object.keys(session?.cookies ?? {})
    const cookieDelta = cookieDone.filter((name) => !beforeCookies.includes(name))
    const stepBase = `${method} ${path} → HTTP ${res.status}${res.redirected ? '(重定向后)' : ''}`
    const setNote = cookieDelta.length ? ` set-cookie+${cookieDelta.join(',')}` : ''
    const ioNote = ` 发送[${sentCookieNote}]${
      rawSetCookies.length ? ` 收到[${rawSetCookies.map(rawSetCookieSummary).join(' | ')}]` : ''
    }`
    if (!res.ok) {
      recordDiagStep(`${stepBase} 非2xx${setNote}${ioNote}`)
      throw new ShehuitongError(
        `HTTP ${res.status}，请求未完成`,
        String(res.status),
        res.status === 401 || res.status === 403,
        path,
      )
    }
    if (!text) {
      recordDiagStep(`${stepBase} 空响应${setNote}${ioNote}`)
      throw new ShehuitongError('服务器返回为空，结果未确认')
    }
    if (/^(please login|未知登录|未登录)$/i.test(trimmed)) {
      recordDiagStep(`${stepBase} 纯文本"${trimmed.slice(0, 20)}"${setNote}${ioNote}`)
      throw new ShehuitongError('社慧通登录已过期，请重新登录', '401', true, path)
    }
    let decoded: unknown
    try {
      decoded = JSON.parse(text)
    } catch {
      recordDiagStep(`${stepBase} 非JSON"${trimmed.slice(0, 30)}"${setNote}${ioNote}`)
      throw new ShehuitongError('响应不是合法 JSON，结果未确认')
    }
    const json = asRecord(decoded)
    const rawCode = json.code
    const code =
      typeof rawCode === 'number'
        ? rawCode
        : typeof rawCode === 'string' && rawCode.trim() !== ''
          ? Number(rawCode)
          : Number.NaN
    if (!Number.isFinite(code)) {
      recordDiagStep(`${stepBase} 缺少code${setNote}${ioNote}`)
      throw new ShehuitongError('响应缺少有效成功码，结果未确认')
    }
    const msg = pickString(json, 'msg', 'message')
    recordDiagStep(`${stepBase} code=${code} msg=${(msg || '-').slice(0, 30)}${setNote}${ioNote}`)
    const allowed = options.allowCodes ?? [0]
    if (code === 401 || /(未知登录|请先登录|请重新登录|登录已过期)/.test(msg)) {
      // code 12 = Inaccessible：官方 App 也是当业务失败弹窗（「选择钱包：msg」），不是会话失效。
      // 实测登录后 /site/list 能成功、只有 select 回 code 12 未知登录，不能因此清掉刚登录的会话。
      if (code === 12) {
        throw new ShehuitongError(msg || '选择钱包失败（code=12）', '12', false, path)
      }
      throw new ShehuitongError(msg || '社慧通登录已过期，请重新登录', '401', true, path)
    }
    if (!allowed.includes(code)) {
      throw new ShehuitongError(msg || `请求失败（code=${code}）`, String(code), false, path)
    }
    return { code, data: json.data, json }
  } catch (err) {
    if (err instanceof ShehuitongError) {
      diagState.failure = {
        path: err.step ?? path,
        http: httpStatus,
        code: err.code ? Number(err.code) : null,
        message: err.message,
        body: rawText.slice(0, 240),
      }
      persistDiag()
      throw err
    }
    if (err instanceof Error && err.name === 'AbortError') {
      recordDiagStep(`${method} ${path} → 超时 发送[${sentCookieNote}]`)
      throw new ShehuitongError('请求超时，结果可能尚未确认，请查询订单状态后再操作')
    }
    recordDiagStep(`${method} ${path} → 网络异常 发送[${sentCookieNote}]`)
    throw new ShehuitongError('网络请求失败，请检查网络后重试')
  } finally {
    clearTimeout(timer)
  }
}

const PENDING_COOKIE_KEY = 'hgt.shehuitong.pending.v1'
const PENDING_COOKIE_TTL_MS = 10 * 60 * 1000

/** 验证码步骤下发的会话 Cookie 落盘：JS 重载 / 切后台被杀后，登录时还能把同一个会话带上 */
async function persistPendingCookies(phone: string, cookies: CookieJar): Promise<void> {
  try {
    if (Object.keys(cookies).length) {
      await AsyncStorage.setItem(
        PENDING_COOKIE_KEY,
        JSON.stringify({ phone, cookies, at: Date.now() }),
      )
    } else {
      await AsyncStorage.removeItem(PENDING_COOKIE_KEY)
    }
  } catch {
    /* 忽略本地缓存失败，内存里的 pendingAuthCookies 仍然可用 */
  }
}

async function restorePendingCookies(phone: string): Promise<CookieJar> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_COOKIE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as { phone?: string; cookies?: CookieJar; at?: number }
    if (!parsed || parsed.phone !== phone) return {}
    if (!parsed.at || Date.now() - parsed.at > PENDING_COOKIE_TTL_MS) return {}
    return parsed.cookies && typeof parsed.cookies === 'object' ? parsed.cookies : {}
  } catch {
    return {}
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function sendShehuitongSmsCode(phone: string): Promise<void> {
  pendingAuthCookies = {}
  selectProbeDone = false
  siteApisProbed = false
  diagState = freshDiagState()
  diagState.at = Date.now()
  // 清掉可能残留的旧验证码 Cookie，避免陈旧会话被带进新一次登录
  await persistPendingCookies(phone.trim(), {})
  persistDiag()
  const holder: ShehuitongSession = {
    phone: phone.trim(),
    cookies: {},
  }
  let sent = false
  const notes: string[] = []
  // 先用错误验证码探一次通道（不会发短信）：返回「验证码错误」说明通道放行；返回 code 9 说明仍被拒
  const probeWrongCode = async (
    label: string,
    path: string,
    body: Record<string, unknown>,
  ): Promise<boolean> => {
    try {
      const res = await sheRequest({ phone: phone.trim(), cookies: {} }, 'POST', path, {
        body,
        rawHeaders: WECHAT_HEADERS,
      })
      notes.push(`${label}探测 code=${res.code}`)
      return true
    } catch (err) {
      const desc =
        err instanceof ShehuitongError ? `code=${err.code ?? '-'} ${err.message}` : '异常'
      // 实测：通道被拒时返回 code=1「请重新进入小程序」/「请重新扫码进入H5应用」或 code=9「未能获取用户授权信息」;
      // 只有明确是「验证码错误/过期」类返回才算通道放行。
      const blocked =
        err instanceof ShehuitongError &&
        (err.code === '9' || /重新进入|重新扫码|H5|授权/.test(err.message))
      if (
        err instanceof ShehuitongError &&
        !err.authInvalid &&
        !blocked &&
        (err.code === '1' || /验证码/.test(err.message))
      ) {
        notes.push(`${label}放行(${desc})`)
        return true
      }
      notes.push(`${label}被拒(${desc})`)
      return false
    }
  }
  if (
    await probeWrongCode('小程序通道', '/register/weixin/useSMSCode', {
      Phone: phone.trim(),
      Code: '000000',
    })
  ) {
    activeLoginFlow = 'weixin'
    diagState.loginFlow = '微信小程序通道（/register/weixin/smscode）'
    try {
      await sheRequest(holder, 'GET', '/register/weixin/smscode', {
        query: { phone: phone.trim() },
        rawHeaders: WECHAT_HEADERS,
      })
      sent = true
    } catch (err) {
      notes.push(`小程序发码失败(${err instanceof Error ? err.message : '未知'})`)
      recordDiagStep(`[通道] 微信小程序通道发送失败（${err instanceof Error ? err.message : '未知'}）`)
    }
  }
  if (
    !sent &&
    (await probeWrongCode('oauth 通道', '/register/oauth/useSMSCode', {
      Type: SHE_OAUTH_TYPE_WEIXIN,
      Phone: phone.trim(),
      Code: '000000',
    }))
  ) {
    activeLoginFlow = 'oauth-weixin'
    diagState.loginFlow = '微信 oauth 通道（/register/oauth/getSMSCode Type=3）'
    try {
      await sheRequest(holder, 'POST', '/register/oauth/getSMSCode', {
        body: { Type: SHE_OAUTH_TYPE_WEIXIN, phone: phone.trim() },
        rawHeaders: WECHAT_HEADERS,
      })
      sent = true
    } catch (err) {
      notes.push(`oauth 发码失败(${err instanceof Error ? err.message : '未知'})`)
      recordDiagStep(`[通道] 微信 oauth 通道发送失败（${err instanceof Error ? err.message : '未知'}）`)
    }
  }
  const flowNote = notes.join(' / ')
  if (!sent) {
    activeLoginFlow = 'app'
    diagState.loginFlow = 'App 通道（/register/app/smscode）'
    try {
      await sheRequest(holder, 'GET', '/register/app/smscode', { query: { phone: phone.trim() } })
    } catch (err2) {
      diagState.flowNote = `${flowNote} → App 通道发码失败`
      persistDiag()
      throw err2
    }
    diagState.flowNote = `${flowNote} → 已用 App 通道发码`
  } else {
    diagState.flowNote = flowNote
  }
  pendingAuthCookies = holder.cookies
  diagState.cookiesAfterSms = Object.keys(holder.cookies)
  await persistPendingCookies(phone.trim(), holder.cookies)
  persistDiag()
}

const PURSE_NUM_KEY = 'hgt.shehuitong.purseNum.v1'

interface SavedPurseNum {
  phone: string
  siteId: number
  purseNum: number
}

async function loadSavedPurseNum(phone: string): Promise<SavedPurseNum | null> {
  try {
    const raw = await AsyncStorage.getItem(PURSE_NUM_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedPurseNum>
    if (!parsed || parsed.phone !== phone) return null
    if (!parsed.siteId || !parsed.purseNum) return null
    return { phone: parsed.phone, siteId: parsed.siteId, purseNum: parsed.purseNum }
  } catch {
    return null
  }
}

async function savePurseNum(phone: string, siteId: number, purseNum: number): Promise<void> {
  try {
    await AsyncStorage.setItem(PURSE_NUM_KEY, JSON.stringify({ phone, siteId, purseNum }))
  } catch {
    /* 忽略本地保存失败 */
  }
}

/** 手动用钱包编号选中钱包（默认钱包号为 0 选不上时使用）；成功后记住该编号并在下次自动使用 */
export async function selectShehuitongPurseByNum(
  session: ShehuitongSession,
  purseNum: number,
): Promise<{ ok: boolean; message: string }> {
  const siteId = session.user?.originSiteId || session.site?.id || 0
  if (!siteId) return { ok: false, message: '缺少网点信息，请刷新后重试' }
  if (!Number.isFinite(purseNum) || purseNum <= 0) {
    return { ok: false, message: '请输入正确的钱包编号' }
  }
  try {
    const result = await selectShehuitongSitePurse(session, siteId, purseNum)
    if (result.noPurse) return { ok: false, message: '这个编号在默认网点未开通或未绑定钱包' }
    if (!result.selected || !session.purse) {
      return { ok: false, message: '没有选中钱包，请检查编号是否正确' }
    }
    if (session.user) {
      session.user.originPurseNum = purseNum
      session.user.originSiteId = siteId
    }
    await savePurseNum(session.phone, siteId, purseNum)
    try {
      await refreshShehuitongPurse(session)
    } catch {
      /* 余额刷新失败不影响已选中的钱包 */
    }
    return { ok: true, message: '' }
  } catch (err) {
    if (err instanceof ShehuitongError) return { ok: false, message: err.message }
    return { ok: false, message: '选择钱包失败，请稍后重试' }
  }
}

export async function selectShehuitongSitePurse(
  session: ShehuitongSession,
  siteId: number,
  purseNum = 0,
): Promise<{ selected: boolean; noPurse: boolean }> {
  const path = `/site/${siteId}.wise/purse/${purseNum}.wise/select`
  const { method, options } = selectRequestInit(selectBodyMode, [0, 11])
  const res = await sheRequest(session, method, path, options)
  const data = asRecord(res.data)
  const site = parseSite(data.Site ?? data.site ?? data.Home)
  const parsedSite =
    site && site.id === siteId
      ? site
      : site
        ? site
        : session.site?.id === siteId
          ? session.site
          : { id: siteId, name: `网点 ${siteId}` }
  if (parsedSite) session.site = { id: parsedSite.id || siteId, name: parsedSite.name }
  if (res.code === 11) {
    // 该网点未开通 / 未绑定钱包：官方 App 此时跳转开通页，不会去读 /purse/selected
    session.purse = null
    return { selected: false, noPurse: true }
  }
  // 只认本次 select 响应里的钱包，不用旧值兜底
  const purse = parsePurse(data, null)
  if (purse) {
    session.purse = purse
    if (purse.siteId && session.site && session.site.id !== purse.siteId) {
      session.site = { id: purse.siteId, name: session.site.name || `网点 ${purse.siteId}` }
    }
    return { selected: true, noPurse: false }
  }
  const stillSelected = Boolean(session.purse && session.purse.siteId === siteId)
  return { selected: stillSelected, noPurse: false }
}

export async function refreshShehuitongPurse(session: ShehuitongSession): Promise<ShehuitongPurse | null> {
  const res = await sheRequest(session, 'GET', '/purse/selected')
  const purse = parsePurse(res.data, session.purse)
  if (purse) {
    session.purse = purse
    if (purse.siteId > 0 && (!session.site || session.site.id !== purse.siteId)) {
      session.site = { id: purse.siteId, name: `网点 ${purse.siteId}` }
    }
  }
  return purse
}

function parseSiteList(data: unknown): ShehuitongSite[] {
  const sites: ShehuitongSite[] = []
  const seen = new Set<number>()
  const addSite = (raw: unknown) => {
    const row = asRecord(raw)
    const site = parseSite(row)
    if (site && !seen.has(site.id)) {
      seen.add(site.id)
      sites.push(site)
    }
  }
  const visit = (value: unknown, depth: number) => {
    if (!value || depth > 5) return
    if (Array.isArray(value)) {
      for (const item of value) {
        const row = asRecord(item)
        const nestedSite = row.Site ?? row.site
        if (nestedSite) visit(nestedSite, depth + 1)
        else addSite(row)
      }
      return
    }
    const obj = asRecord(value)
    for (const key of ['List', 'list', 'Sites', 'sites', 'Rows', 'rows', 'Items', 'items', 'Data', 'data']) {
      if (Array.isArray(obj[key])) visit(obj[key], depth + 1)
    }
    if (obj.Site || obj.site) visit(obj.Site ?? obj.site, depth + 1)
  }
  visit(data, 0)
  return sites
}

export async function searchShehuitongSites(
  session: ShehuitongSession,
  q: string,
): Promise<ShehuitongSite[]> {
  const trimmed = q.trim()
  const queries: (Record<string, string | number | undefined> | undefined)[] = trimmed
    ? [{ q: trimmed, IsExistPurse: 'true' }, { q: trimmed }]
    : [{ q: '', IsExistPurse: 'true' }, { q: '' }, { IsExistPurse: 1 }, undefined]
  let lastError: unknown = null
  for (const query of queries) {
    try {
      const res = await sheRequest(session, 'GET', '/site/list', {
        query,
        allowCodes: [0, 11],
      })
      const sites = parseSiteList(res.data)
      if (sites.length || trimmed) return sites
    } catch (err) {
      if (err instanceof ShehuitongError && err.authInvalid) throw err
      lastError = err
    }
  }
  if (lastError) throw lastError
  return []
}

export async function fetchShehuitongSites(session: ShehuitongSession): Promise<ShehuitongSite[]> {
  const queries: (Record<string, string | number | undefined> | undefined)[] = [
    { UserLngLat: '0_0', IsExistPurse: 1 },
    { UserLngLat: '0_0' },
    { q: '', CityCode: '', IsExistPurse: 'true', UserLngLat: '' },
    { q: '', IsExistPurse: 1 },
    undefined,
  ]
  for (const query of queries) {
    try {
      const res = await sheRequest(session, 'GET', '/site/list', {
        query,
        allowCodes: [0, 11],
      })
      const sites = parseSiteList(res.data)
      if (sites.length) return sites
    } catch (err) {
      if (err instanceof ShehuitongError && err.authInvalid) throw err
    }
  }
  return []
}

export async function resolveShehuitongSitePurse(session: ShehuitongSession): Promise<void> {
  await resolveShehuitongBinding(session)
}

async function resolveShehuitongBinding(session: ShehuitongSession): Promise<void> {
  const user = session.user
  const trySelect = async (siteId: number, purseNum: number): Promise<boolean> => {
    if (!siteId || siteId < 0) return false
    try {
      const result = await selectShehuitongSitePurse(session, siteId, purseNum)
      return result.selected
    } catch (err) {
      if (err instanceof ShehuitongError && err.authInvalid) throw err
      recordDiagStep(
        `select(${siteId}/${purseNum}) 失败: ${err instanceof Error ? err.message : '未知错误'}`,
      )
      return false
    }
  }
  if (
    user?.originSiteId &&
    user.originSiteId > 0 &&
    (!session.site || session.site.id !== user.originSiteId || !session.purse)
  ) {
    let first = await trySelect(user.originSiteId, user.originPurseNum || 0)
    if (!first && !user.originPurseNum) {
      const saved = await loadSavedPurseNum(session.phone)
      if (saved && saved.siteId === user.originSiteId) {
        recordDiagStep(`[钱包] 尝试本机记住的钱包号 ${saved.purseNum}`)
        first = await trySelect(user.originSiteId, saved.purseNum)
        if (first) user.originPurseNum = saved.purseNum
      }
    }
    if (!first) {
      await probeSelectVariants(session, user.originSiteId, user.originPurseNum || 0)
      await probeSiteApis(session, user.originSiteId)
      if (selectBodyMode !== 'default') {
        const retried = await trySelect(user.originSiteId, user.originPurseNum || 0)
        if (retried) recordDiagStep(`[变体] 采用 ${selectBodyMode} 后 select 成功`)
      }
    }
  }
  // 官方 App 的顺序是「先 select 选中钱包，才有 /purse/selected」。
  // 以前不管有没有选中钱包都直接读 /purse/selected：未绑钱包（OriginSiteID=0）或
  // 还没 select 的会话会被服务器回「未知登录 / please login」，登录后就被误判成未登录。
  if (session.purse) {
    try {
      await refreshShehuitongPurse(session)
    } catch (err) {
      if (err instanceof ShehuitongError && err.authInvalid) throw err
      recordDiagStep(
        `purse/selected 失败: ${err instanceof Error ? err.message : '未知错误'}`,
      )
    }
  }
  if (session.purse?.siteId && !session.site) {
    session.site = { id: session.purse.siteId, name: `网点 ${session.purse.siteId}` }
  }
  const needsLookup =
    !session.site ||
    !session.purse ||
    session.site.name.startsWith('网点 ')
  if (needsLookup) {
    // 探针：记录网点列表的数量/形状，定位「默认网点 685 为什么选不了钱包」
    const probeList = async (
      label: string,
      query: Record<string, string | number | undefined>,
    ): Promise<ShehuitongSite[]> => {
      try {
        const res = await sheRequest(session, 'GET', '/site/list', {
          query,
          allowCodes: [0, 11, 12],
        })
        const sites = parseSiteList(res.data)
        const topKeys = Array.isArray(res.data)
          ? 'Array'
          : Object.keys(asRecord(res.data)).slice(0, 6).join(',')
        const firstRow =
          Array.isArray(res.data) && res.data.length
            ? Object.keys(asRecord(res.data[0])).slice(0, 12).join(',')
            : ''
        recordDiagStep(
          `[网点] ${label}: code=${res.code} 数量=${sites.length} data=${topKeys || '-'}${
            firstRow ? ` 首行字段=${firstRow}` : ''
          }${sites.length ? ` ids=${sites.slice(0, 8).map((s) => s.id).join(',')}` : ''}`,
        )
        return sites
      } catch (err) {
        recordDiagStep(`[网点] ${label} 失败: ${err instanceof Error ? err.message : '未知错误'}`)
        return []
      }
    }
    const mineSites = await probeList('我的网点(IsExistPurse=1)', {
      UserLngLat: '0_0',
      IsExistPurse: 1,
    })
    const allSites = await probeList('全部网点(IsExistPurse=2)', {
      UserLngLat: '0_0',
      IsExistPurse: 2,
    })
    if (user?.originSiteId) {
      recordDiagStep(
        `[网点] 默认网点 ${user.originSiteId} 在我的网点:${
          mineSites.some((s) => s.id === user.originSiteId) ? '是' : '否'
        } 在全部网点:${allSites.some((s) => s.id === user.originSiteId) ? '是' : '否'}`,
      )
    }
    const sites = mineSites
    if (sites.length) {
      const order: ShehuitongSite[] = []
      const push = (s?: ShehuitongSite | null) => {
        if (s && order.length < 4 && !order.some((item) => item.id === s.id)) order.push(s)
      }
      if (session.purse?.siteId) push(sites.find((s) => s.id === session.purse?.siteId))
      if (user?.originSiteId) push(sites.find((s) => s.id === user.originSiteId))
      if (sites.length === 1) push(sites[0])
      for (const s of sites) push(s)
      for (const candidate of order) {
        if (session.purse && session.purse.siteId === candidate.id) break
        const selected = await trySelect(
          candidate.id,
          candidate.id === user?.originSiteId ? user?.originPurseNum ?? 0 : 0,
        )
        if (!selected) {
          recordDiagStep(`select 未选中钱包(site=${candidate.id})`)
          continue
        }
        if (session.purse) {
          if (candidate.name) session.site = candidate
          recordDiagStep(
            `[网点] select 成功: site=${candidate.id} purse=${session.purse.num} ${
              session.purse.name || ''
            }`.trim(),
          )
          try {
            await refreshShehuitongPurse(session)
          } catch (err) {
            if (err instanceof ShehuitongError && err.authInvalid) throw err
            recordDiagStep(
              `purse/selected 失败: ${err instanceof Error ? err.message : '未知错误'}`,
            )
          }
          break
        }
      }
    }
  }
  if (session.site && session.site.name.startsWith('网点 ') && session.purse?.name) {
    // 保留占位网点名称，等下一次刷新继续补全
  }
  if (session.site && !session.purse) {
    session.purse = null
  }
}

export async function loginShehuitong(phone: string, code: string): Promise<ShehuitongSession> {
  selectProbeDone = false
  siteApisProbed = false
  let baseCookies = pendingAuthCookies
  if (!Object.keys(baseCookies).length) {
    baseCookies = await restorePendingCookies(phone.trim())
    diagState.restoredPending = Object.keys(baseCookies).length > 0
  }
  const holder: ShehuitongSession = {
    phone: phone.trim(),
    cookies: { ...baseCookies },
  }
  const loginBody = { Phone: phone.trim(), Code: code.trim() }
  const translateLoginError = (err: unknown): unknown => {
    // 服务器对「验证码不对/过期」只回 { code: 1 }（没有 msg），翻译成人话
    if (
      err instanceof ShehuitongError &&
      err.code === '1' &&
      err.message.startsWith('请求失败')
    ) {
      return new ShehuitongError('验证码错误或已过期，请重新获取后再试。', err.code, false, err.step)
    }
    return err
  }
  let res: Awaited<ReturnType<typeof sheRequest>>
  const loginByOauth = () =>
    sheRequest(holder, 'POST', '/register/oauth/useSMSCode', {
      body: { Type: SHE_OAUTH_TYPE_WEIXIN, ...loginBody },
      rawHeaders: WECHAT_HEADERS,
    })
  const loginByWeixin = () =>
    sheRequest(holder, 'POST', '/register/weixin/useSMSCode', {
      body: { ...loginBody },
      rawHeaders: WECHAT_HEADERS,
    })
  const loginByApp = async () => {
    const appHolder: ShehuitongSession = { phone: phone.trim(), cookies: { ...holder.cookies } }
    const appRes = await sheRequest(appHolder, 'POST', '/register/app/useSMSCode', { body: loginBody })
    holder.cookies = appHolder.cookies
    return appRes
  }
  try {
    if (activeLoginFlow === 'weixin') {
      diagState.loginFlow = '微信小程序通道（/register/weixin/useSMSCode）'
      res = await loginByWeixin()
    } else if (activeLoginFlow === 'oauth-weixin') {
      diagState.loginFlow = '微信 oauth 通道（/register/oauth/useSMSCode Type=3）'
      res = await loginByOauth()
    } else {
      diagState.loginFlow = 'App 通道（/register/app/useSMSCode）'
      res = await loginByApp()
    }
  } catch (err) {
    if (activeLoginFlow === 'app') throw translateLoginError(err)
    recordDiagStep(
      `[通道] 微信小程序通道登录失败（${err instanceof Error ? err.message : '未知'}），改用 App 通道重试`,
    )
    try {
      res = await loginByApp()
      diagState.loginFlow = 'App 通道（回退）'
    } catch (err2) {
      throw translateLoginError(err2)
    }
  }
  pendingAuthCookies = {}
  await persistPendingCookies(phone.trim(), {})
  const data = asRecord(res.data)
  const userRow = data.User ?? data.user
  if (userRow) holder.user = parseUser(userRow)
  const token = extractShehuitongToken(res.data) || extractShehuitongToken(userRow)
  if (token) holder.token = token
  diagState.at = Date.now()
  diagState.loginCode = res.code
  diagState.loginKeys = Object.keys(res.json)
  diagState.loginDataKeys = Object.keys(data)
  diagState.tokenFound = Boolean(token)
  diagState.cookiesAfterLogin = Object.keys(holder.cookies)
  const firstCookieValue = Object.values(holder.cookies)[0] ?? ''
  diagState.cookieShape = firstCookieValue ? cookieShapeNote(firstCookieValue) : ''
  diagState.userKeys = userRow ? Object.keys(asRecord(userRow)) : []
  diagState.originSite = holder.user?.originSiteId ?? 0
  diagState.originPurse = holder.user?.originPurseNum ?? 0
  persistDiag()
  const site = parseSite(data.Site ?? data.site ?? data.Home)
  if (site) holder.site = site
  // 官方登录只使用 data.User；钱包必须经过 /site/{id}/purse/{num}/select 成功后才写入会话
  try {
    // 官方 App 在 useSMSCode 之后会先跳页面再选钱包（中间隔了几百毫秒）；
    // 我们这里是同一拍紧接着发请求，服务器会话还没落盘时会被判成「未知登录」，
    // 所以先等一小会儿，仍然判未登录就再等一次重试。
    await sleep(350)
    try {
      await resolveShehuitongBinding(holder)
    } catch (err) {
      if (!(err instanceof ShehuitongError) || !err.authInvalid) throw err
      diagState.bindingRetried = true
      persistDiag()
      await sleep(700)
      await resolveShehuitongBinding(holder)
    }
  } catch (err) {
    // 注意：走到这里说明 useSMSCode 已经登录成功（code 0）。
    // 后续补全网点/钱包的接口若报「未登录」，不能把已经成功的登录判成失败，
    // 否则用户会卡在「未知登录」重试。保留会话，让页面上的「刷新」再试即可。
    if (err instanceof ShehuitongError) {
      holder.bindingError = err.message
      holder.bindingStep = err.step
      diagState.bindingError = err.message
      diagState.bindingStep = err.step
      persistDiag()
    }
  }
  return holder
}

function extractShehuitongToken(raw: unknown): string {
  const row = asRecord(raw)
  const keys = [
    'Token',
    'token',
    'TokenID',
    'TokenId',
    'tokenId',
    'AccessToken',
    'accessToken',
    'AuthToken',
    'authToken',
    'SessionId',
    'sessionId',
    'SessionKey',
    'sessionKey',
    'Key',
    'key',
    'Ticket',
    'ticket',
  ]
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

export async function scanShehuitongPos(
  session: ShehuitongSession,
  rawQr: string,
): Promise<{ site: ShehuitongSite | null; pos: ShehuitongPos }> {
  const res = await sheRequest(session, 'POST', '/portal/scanPos', {
    body: { URL: rawQr.trim() },
    allowCodes: [0, 22],
  })
  const data = asRecord(res.data)
  const site = parseSite(data.Site)
  const pos = parsePos(data.Pos, site?.id ?? session.site?.id ?? 0)
  if (!pos) throw new ShehuitongError('二维码未返回可用设备信息，请确认扫码的是社慧通设备码')
  return { site, pos }
}

export async function fetchShehuitongQuote(
  session: ShehuitongSession,
  siteId: number,
  modeId: number,
  quoteNum: number,
): Promise<ShehuitongQuote> {
  const res = await sheRequest(
    session,
    'GET',
    `/site/${siteId}.wise/config/quote/${modeId}/${quoteNum}.wise`,
  )
  const data = asRecord(res.data)
  const scene = asRecord(data.Scene)
  const options: ShehuitongQuoteOption[] = []
  if (Array.isArray(data.Options)) {
    data.Options.forEach((item, arrayIndex) => {
      const row = asRecord(item)
      const index = pickInt(row, 'Index') || arrayIndex
      const price = pickNumber(row, 'Price', 'price')
      const qty = pickInt(row, 'Qty', 'qty')
      const name = pickString(row, 'Name', 'name') || `${price.toFixed(2)} 元`
      options.push({ index, name, price, qty, raw: { ...row } })
    })
  }
  const price = pickNumber(data, 'Price')
  const qty = pickInt(data, 'Qty')
  if (!options.length && price > 0) {
    options.push({
      index: 0,
      name: qty > 0 ? `${price.toFixed(2)} 元 / ${qty} 分钟` : `${price.toFixed(2)} 元`,
      price,
      qty,
      raw: { Price: price, Qty: qty },
    })
  }
  return {
    sceneId: pickInt(scene, 'ID'),
    sceneName: pickString(scene, 'Name'),
    active: readFlag(data.Active, true),
    notice: pickString(data, 'Notice'),
    price,
    qty,
    options,
  }
}

export async function fetchShehuitongWashRelation(
  session: ShehuitongSession,
  siteId: number,
  posId: number,
): Promise<ShehuitongWashRelation> {
  const res = await sheRequest(session, 'GET', `/site/${siteId}.wise/config/pos/${posId}.wise/relation`)
  return parseWashRelation(res.data)
}

export function isShehuitongWasher(pos: ShehuitongPos | null | undefined): boolean {
  return pos?.modeId === 601 || pos?.modeId === 602
}

export async function startShehuitongOrder(
  session: ShehuitongSession,
  posId: number,
  option: ShehuitongQuoteOption,
  optionIndex: number,
  wash?: ShehuitongWashSelection,
): Promise<ShehuitongOrder> {
  const res = await sheRequest(session, 'POST', '/purse/selected/startOrder', {
    body: {
      Pos: { ID: posId },
      Option: option.raw ?? { Index: option.index, Name: option.name, Price: option.price, Qty: option.qty },
      OptionIndex: optionIndex,
      Type: 3,
      NToken: '',
      ConnStart: { ID: 0 },
      ReserveON: false,
      BlePosState: { BlePosON: false, OrderCount: 0 },
      UserTicketID: '',
      PYPON: false,
      WashSelect: {
        DetOptionIndex: wash?.detergent?.index ?? -1,
        DetOption: wash?.detergent?.raw ?? {},
        DisOptionIndex: wash?.disinfectant?.index ?? -1,
        DisOption: wash?.disinfectant?.raw ?? {},
      },
      FreeCleanON: Boolean(wash?.freeClean),
    },
  })
  const data = asRecord(res.data)
  const orderRaw = data.Order && typeof data.Order === 'object' ? data.Order : data
  const serial = pickString(asRecord(orderRaw), 'Serial') || pickString(data, 'Serial')
  if (!serial) throw new ShehuitongError('下单响应缺少订单号，结果未确认，请刷新订单/余额核对')
  return parseOrder(orderRaw, serial)
}

export async function fetchShehuitongOrder(
  session: ShehuitongSession,
  serial: string,
): Promise<ShehuitongOrder> {
  const res = await sheRequest(session, 'GET', `/purse/selected/order/${encodeURIComponent(serial)}.wise`)
  const data = asRecord(res.data)
  const order = parseOrder(data, serial)
  if (!order.serial) throw new ShehuitongError('订单详情缺少订单号，结果未确认')
  return order
}

export async function fetchShehuitongOrderLineStatus(
  session: ShehuitongSession,
  serial: string,
): Promise<ShehuitongOrderLineStatus> {
  const res = await sheRequest(
    session,
    'GET',
    `/purse/selected/order/${encodeURIComponent(serial)}.wise/lineStatus`,
  )
  const data = asRecord(res.data)
  return {
    orderSerial: pickString(data, 'OrderSerial', 'Serial') || serial,
    posId: pickInt(data, 'PosID', 'PosId'),
    startStatus: readFlag(data.StartStatus),
    stopStatus: readFlag(data.StopStatus),
  }
}

export async function startShehuitongWash(
  session: ShehuitongSession,
  serial: string,
  posId: number,
): Promise<void> {
  await sheRequest(session, 'POST', '/purse/selected/startWash', {
    body: { Serial: serial, PosID: posId },
  })
}

export async function stopShehuitongWash(
  session: ShehuitongSession,
  serial: string,
  posId: number,
): Promise<void> {
  await sheRequest(session, 'POST', '/purse/selected/stopWash', {
    body: { Serial: serial, PosID: posId },
  })
}

export async function controlShehuitongOrder(
  session: ShehuitongSession,
  serial: string,
  act: ShehuitongOrderAct,
): Promise<void> {
  await sheRequest(session, 'POST', '/purse/selected/order/cmdCtrlOrderPort', {
    body: { Serial: serial, PortIndex: 0, OrderAct: act },
  })
}
