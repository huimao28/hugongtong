import * as Crypto from 'expo-crypto'

export const QZHQ_BASE = 'https://qzhqapi.china-qzxy.cn/combination'
export const QZHQ_APP_ID = '10006'

export interface QzhqSession {
  telPhone: string
  loginCode: string
  projectId: number
  accountId?: number
  name?: string
  studentNo?: string
}

export class QzhqError extends Error {
  code?: number

  constructor(message: string, code?: number) {
    super(message)
    this.name = 'QzhqError'
    this.code = code
  }
}

export interface QzhqEnvelope<T = unknown> {
  errorCode: number
  message?: string
  data?: T
}

export interface QzhqDevice {
  snCode: string
  devMac: string
  DevName?: string
  DevDescript?: string
  Dsbtypeid: number
  devTypeStatus: number
  isOnline: number
  IsUse?: number
  DevID?: number
  DevTypeName?: string
  QUName?: string
  LDName?: string
  LCName?: string
  FJName?: string
  PrjName?: string
}

export interface QzhqBill {
  dealDate: string
  dealMark?: string
  xfMoney?: number
  upMoney?: number
  perMoney?: number
  areaName?: string
  opName?: string
  description?: string
  consumeType?: string
}

export interface QzhqDeviceStatus {
  state: 'idle' | 'busy' | 'mine' | 'offline'
  message?: string
  timeIds?: string
  perMoney?: number
  isOwner?: boolean
}

type ParamValue = string | number | undefined | null

const REQUEST_TIMEOUT_MS = 15000

/** 服务端布尔值兼容 true/1/"1"/"true"，其余（"false"/"0"/缺失）一律按否处理 */
function parseOwnerFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (typeof value === 'string') return /^(1|true)$/i.test(value.trim())
  return false
}

async function md5(value: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, value)
}

async function request<T = unknown>(
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, ParamValue>,
  session?: QzhqSession | null,
  anonymous = false,
): Promise<QzhqEnvelope<T>> {
  const body: Record<string, ParamValue> = {
    ...params,
    phoneSystem: 'WeChat',
    version: '5.0.0',
  }
  if (session && !anonymous) {
    if (!('projectId' in body)) body.projectId = session.projectId
    if (!('loginCode' in body)) body.loginCode = session.loginCode
  }
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(body)) {
    if (value !== undefined && value !== null) query.append(key, String(value))
  }

  let url = `${QZHQ_BASE}${path}`
  const init: RequestInit = {
    method,
    headers: {
      Accept: 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36 MicroMessenger/8.0',
    },
  }
  if (method === 'GET') {
    url += `${url.includes('?') ? '&' : '?'}${query.toString()}`
  } else {
    init.headers = {
      ...(init.headers as Record<string, string>),
      'Content-Type': 'application/x-www-form-urlencoded',
    }
    init.body = query.toString()
  }

  // 连接与读取正文共用 15 秒截止时间：超时不自动重试写请求，提示「结果未确认」由界面刷新对账
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  let text: string
  try {
    res = await fetch(url, { ...init, signal: controller.signal })
    text = await res.text()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new QzhqError('趣智服务响应超时，结果未确认，请稍后刷新查看。')
    }
    throw new QzhqError('趣智服务网络异常，结果未确认，请检查网络后重试。')
  } finally {
    clearTimeout(timer)
  }
  let json: QzhqEnvelope<T>
  try {
    json = JSON.parse(text) as QzhqEnvelope<T>
  } catch {
    throw new QzhqError('趣智服务返回异常，结果未确认，请稍后重试。')
  }
  if (!res.ok) throw new QzhqError(`趣智服务返回 ${res.status}`)
  const rawCode = (json as { errorCode?: unknown }).errorCode
  const code =
    typeof rawCode === 'number'
      ? rawCode
      : typeof rawCode === 'string' && rawCode.trim() !== ''
        ? Number(rawCode)
        : Number.NaN
  if (!Number.isInteger(code)) {
    throw new QzhqError('趣智服务返回异常，结果未确认，请稍后重试。')
  }
  json.errorCode = code
  if (json.errorCode === 8) {
    throw new QzhqError('趣智登录已过期，请重新登录。', 8)
  }
  return json
}

export async function sendQzhqCode(phone: string): Promise<void> {
  const secret = await md5(`${phone.slice(0, 3)}${phone.slice(7, 11)}klcx`)
  const res = await request(
    'GET',
    '/user/verifyCode',
    { telPhone: phone, secret, typeId: 3 },
    null,
    true,
  )
  if (res.errorCode !== 0) {
    throw new QzhqError(res.message || '验证码发送失败')
  }
}

export async function smsLoginQzhq(
  phone: string,
  code: string,
): Promise<QzhqSession> {
  const res = await request<QzhqSession>(
    'POST',
    '/sms/login',
    { phone, msg: code },
    null,
    true,
  )
  if (res.errorCode !== 0 || !res.data) {
    throw new QzhqError(res.message || '验证码错误或已过期')
  }
  return {
    telPhone: res.data.telPhone || phone,
    loginCode: res.data.loginCode,
    projectId: res.data.projectId || 47,
    accountId: res.data.accountId,
    name: res.data.name,
    studentNo: res.data.studentNo,
  }
}

export async function fetchQzhqUser(
  session: QzhqSession,
): Promise<Record<string, unknown>> {
  const res = await request<Record<string, unknown>>(
    'GET',
    '/user/info',
    { telPhone: session.telPhone },
    session,
  )
  return (res.data as Record<string, unknown>) || {}
}

export function formatQzhqMac(mac: string): string {
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  const pairs = hex.match(/.{1,2}/g) || []
  return pairs.join(':')
}

export function parseQzhqQr(text: string): { mac: string; snCode: string } | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('KLCXKJ-Water')) {
    const parts = trimmed.split(',')
    const rawMac = (parts[2] || '').trim()
    if (!rawMac) return null
    const formatted = formatQzhqMac(rawMac)
    return { mac: formatted, snCode: formatted.replace(/:/g, '') }
  }
  // 兼容直接扫到 SN / MAC 的情况
  const digits = trimmed.replace(/[^0-9a-fA-F]/g, '')
  if (digits.length === 12 && /^[0-9a-fA-F:]+$/.test(trimmed.replace(/-/g, ':'))) {
    const formatted = formatQzhqMac(digits)
    return { mac: formatted, snCode: formatted.replace(/:/g, '') }
  }
  return null
}

export async function findQzhqDevice(
  mac: string,
  session: QzhqSession,
): Promise<QzhqDevice | null> {
  const res = await request<QzhqDevice[]>(
    'GET',
    '/device/info/list',
    { projectId: session.projectId, macList: formatQzhqMac(mac) },
    session,
  )
  if (res.errorCode !== 0) {
    throw new QzhqError(res.message || '设备查询失败')
  }
  return Array.isArray(res.data) && res.data.length ? res.data[0] : null
}

export async function fetchQzhqDeviceStatus(
  snCode: string,
  session: QzhqSession,
): Promise<QzhqDeviceStatus> {
  const res = await request<{
    isOwner?: boolean
    timeIds?: string
    perMoney?: number
  }>('POST', '/order/query/deviceStatus', {
    deviceSncode: snCode,
    telPhone: session.telPhone,
    appId: QZHQ_APP_ID,
  }, session)

  if (res.errorCode === 307) {
    const data = res.data || {}
    const isOwner = parseOwnerFlag(data.isOwner)
    return {
      state: isOwner ? 'mine' : 'busy',
      message: res.message || '设备正在使用中',
      // 不是本人的订单不返回 timeIds，避免误用他人订单号去关水
      timeIds: isOwner ? data.timeIds : undefined,
      perMoney: isOwner ? data.perMoney : undefined,
      isOwner,
    }
  }
  if (res.errorCode === 0 && (res.data === null || res.data === undefined)) {
    return { state: 'idle' }
  }
  if (res.errorCode === 311 || res.errorCode === 314) {
    return { state: 'offline', message: res.message || '设备暂不可用' }
  }
  // 未列举的错误码不能当成空闲（否则可能把进行中的订单当已结束、或误以为已关闭）
  throw new QzhqError(res.message || `设备状态未确认（${res.errorCode}）`, res.errorCode)
}

export async function startQzhqWater(
  snCode: string,
  session: QzhqSession,
): Promise<void> {
  const res = await request<null>(
    'POST',
    '/order/downRate/snWater',
    { deviceSncode: snCode, telPhone: session.telPhone, appId: QZHQ_APP_ID },
    session,
  )
  if (res.errorCode !== 0) {
    throw new QzhqError(res.message || '开启失败，请稍后重试')
  }
}

export async function closeQzhqOrder(
  snCode: string,
  timeIds: string,
  session: QzhqSession,
): Promise<void> {
  const res = await request<null>(
    'POST',
    '/order/send/closeOrder',
    {
      deviceSncode: snCode,
      telPhone: session.telPhone,
      timeIds,
      appId: QZHQ_APP_ID,
    },
    session,
  )
  if (res.errorCode !== 0) {
    throw new QzhqError(res.message || '关闭失败，请稍后重试')
  }
}

export async function fetchQzhqCloseOrderRst(
  snCode: string,
  timeIds: string,
  session: QzhqSession,
): Promise<{ closed: boolean; code: number; message?: string }> {
  const res = await request<unknown>(
    'POST',
    '/order/query/closeOrder/rst',
    {
      deviceSncode: snCode,
      timeIds,
      appId: QZHQ_APP_ID,
    },
    session,
  )
  const code = res.errorCode
  const message = res.message
  return {
    // 只认明确的关闭码，不再凭提示文案判断
    closed: code === 0 || code === 40,
    code,
    message,
  }
}

export interface QzhqConsumeResult {
  upMoney: number
  perMoney: number
  fishTime?: string
}

export async function fetchQzhqConsume(
  snCode: string,
  timeIds: string,
  session: QzhqSession,
): Promise<QzhqConsumeResult> {
  const res = await request<{
    upMoney?: number
    perMoney?: number
    fishTime?: string
  }>(
    'POST',
    '/order/query/consume/info',
    {
      telPhone: session.telPhone,
      timeIds,
      appId: QZHQ_APP_ID,
      deviceSncode: snCode,
    },
    session,
  )
  if (res.errorCode !== 0) {
    throw new QzhqError(res.message || '费用查询失败', res.errorCode)
  }
  if (!res.data || typeof res.data !== 'object') {
    throw new QzhqError('费用信息尚未生成', res.errorCode)
  }
  const data = res.data
  const upMoney = Number(data.upMoney)
  if (data.upMoney === undefined || data.upMoney === null || !Number.isFinite(upMoney)) {
    throw new QzhqError('费用金额异常', res.errorCode)
  }
  return {
    upMoney,
    perMoney: Number(data.perMoney ?? 0),
    fishTime: data.fishTime,
  }
}

export async function fetchQzhqWallet(
  session: QzhqSession,
): Promise<Record<string, unknown>> {
  const res = await request<Record<string, unknown>>(
    'GET',
    '/wallet/my',
    { telPhone: session.telPhone },
    session,
  )
  return (res.data as Record<string, unknown>) || {}
}

export async function fetchQzhqBills(
  session: QzhqSession,
  typeId = 0,
  curNum = 1,
): Promise<QzhqBill[]> {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  const res = await request<QzhqBill[]>(
    'GET',
    '/wallet/billList',
    {
      telPhone: session.telPhone,
      curNum,
      typeId,
      beginDate: '2025-09-01 00:00:00',
      endDate,
      isOpUser: 0,
    },
    session,
  )
  if (res.errorCode !== 0) return []
  return Array.isArray(res.data) ? res.data : []
}

export async function fetchAllQzhqBills(
  session: QzhqSession,
  typeId = 0,
  maxPages = 30,
): Promise<QzhqBill[]> {
  const all: QzhqBill[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= maxPages; page += 1) {
    const list = await fetchQzhqBills(session, typeId, page)
    if (!list.length) break
    let added = 0
    for (const bill of list) {
      const key = [
        bill.dealDate,
        bill.opName,
        bill.areaName,
        bill.description,
        bill.xfMoney,
        bill.upMoney,
      ].join('|')
      if (seen.has(key)) continue
      seen.add(key)
      all.push(bill)
      added += 1
    }
    if (added === 0) break
  }
  return all
}

export async function fetchQzhqPerMoney(
  mainTypeId: number,
  session: QzhqSession,
): Promise<number> {
  try {
    const res = await request<string | number>(
      'GET',
      '/order/perMoney',
      { mainTypeId, projectId: session.projectId },
      session,
    )
    const parsed = Number(res.data)
    return Number.isFinite(parsed) ? parsed : mainTypeId === 4 ? 3 : 1
  } catch {
    return mainTypeId === 4 ? 3 : 1
  }
}
