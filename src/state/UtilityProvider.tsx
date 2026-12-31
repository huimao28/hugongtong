import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import * as H from '../services/hbeu'
import * as L from '../services/life798'
import { clearDeepSeekSession } from '../services/deepseek'
import * as Q from '../services/qzhq'
import * as EM from '../utils/elecMeters'
import { AppState } from 'react-native'

const QZHQ_KEY = 'hgt.qzhq.v1'
const HBEU_KEY = 'hgt.hbeu.v1'
const EHALL_KEY = 'hgt.ehall.v1'
const DEVICES_KEY = 'hgt.utility.devices.v1'
const ROOM_KEY = 'hgt.utility.room.v1'
const ELEC_METERS_KEY = 'hgt.utility.elecMeters.v1'
const PROVIDER_KEY = 'hgt.utility.provider.v1'
const LIFE798_KINDS_KEY = 'hgt.life798.deviceKinds.v1'
const EMPTY_LIFE798_KINDS: Record<string, L.Life798WaterKind> = {}

export type UtilityProviderId = 'qzhq' | 'life798'

export interface Life798Active {
  deviceId: string
  kind: L.Life798WaterKind
  startedAt: number
}

export type UtilitySlot = 'shower' | 'left' | 'right'
export type DeviceKind = 'shower' | 'dispenser'

export interface BoundDevice {
  slot: UtilitySlot
  kind: DeviceKind
  snCode: string
  mac: string
  name: string
  customName?: string
  location: string
  room?: string
  dsbType?: number
  boundAt: number
}

export interface LiveStatus {
  state: 'idle' | 'busy' | 'mine' | 'offline' | 'unknown'
  message?: string
  timeIds?: string
  perMoney?: number
  at: number
}

export interface ActiveWater {
  slot: UtilitySlot
  snCode: string
  timeIds?: string
  startedAt: number
  phase: 'starting' | 'running' | 'stopping' | 'unverified'
}

export interface WaterResult {
  slot: UtilitySlot
  /** null = 费用待确认（已确认关闭，但费用暂时没查到） */
  amount: number | null
  durationSeconds: number
  fishTime?: string
  at: number
}

export interface ElecRoom {
  xiaoqu: string
  xiaoquName: string
  loudong: string
  loudongName: string
  room: string
  roomName: string
}

export interface ElecData {
  surplus: number
  totalAmp: number
  usedAmp: number
  updatedAt: number
}

export interface CardInfo {
  balance: number
  account?: string
  name?: string
  cardName?: string
  lost?: boolean
}

export const SLOT_META: Record<
  UtilitySlot,
  { title: string; short: string; kind: DeviceKind; unit: string; rate: number }
> = {
  shower: { title: '宿舍热水', short: '淋浴热水', kind: 'shower', unit: '热水表', rate: 3 },
  left: { title: '1号饮水机', short: '1号', kind: 'dispenser', unit: '饮水机', rate: 1 },
  right: { title: '2号饮水机', short: '2号', kind: 'dispenser', unit: '饮水机', rate: 1 },
}

function defaultRoom(): ElecRoom {
  return {
    xiaoqu: '',
    xiaoquName: '',
    loudong: '',
    loudongName: '',
    room: '',
    roomName: '',
  }
}

interface UtilityContextValue {
  hydrated: boolean
  qzhq: Q.QzhqSession | null
  hbeu: H.HbeuSession | null
  ehallLogged: boolean
  devices: Record<UtilitySlot, BoundDevice | null>
  statuses: Record<string, LiveStatus | undefined>
  active: Partial<Record<UtilitySlot, ActiveWater>>
  lastResult: WaterResult | null
  bills: Q.QzhqBill[]
  billsLoading: boolean
  qzhqError: string | null
  sendCode: (phone: string) => Promise<void>
  loginQzhq: (phone: string, code: string) => Promise<void>
  logoutQzhq: () => Promise<void>
  loginHbeu: (session: H.HbeuSession) => Promise<void>
  logoutHbeu: () => Promise<void>
  loginEhall: () => Promise<void>
  logoutEhall: () => Promise<void>
  refreshStatus: (slot: UtilitySlot) => Promise<void>
  refreshAllStatuses: () => Promise<void>
  /** 用户手动确认「我已关闭」：直接结束本机的进行中/待确认记录（不改变服务端订单） */
  dismissWater: (slot: UtilitySlot) => void
  bindDevice: (slot: UtilitySlot, qrText: string) => Promise<BoundDevice>
  unbindDevice: (slot: UtilitySlot) => Promise<void>
  renameDevice: (slot: UtilitySlot, name: string) => Promise<void>
  startWater: (slot: UtilitySlot) => Promise<void>
  stopWater: (slot: UtilitySlot) => Promise<WaterResult>
  refreshBills: () => Promise<void>
  clearLastResult: () => void
  card: CardInfo | null
  cardLoading: boolean
  cardError: string | null
  refreshCard: () => Promise<void>
  elec: ElecData | null
  elecLoading: boolean
  elecError: string | null
  /** 已保存的电表（支持空调 + 照明等多块表同屏切换） */
  elecMeters: EM.ElecMeter[]
  activeElecId: string
  elecDataById: Record<string, EM.ElecData>
  elecErrorsById: Record<string, string>
  selectElecMeter: (id: string) => Promise<void>
  /** 追加一块电表（空调/照明），返回 'added' | 'updated' | 'limit' | 'invalid' */
  addElecMeter: (room: ElecRoom, label?: string) => Promise<EM.UpsertMeterResult['status']>
  removeElecMeter: (id: string) => Promise<void>
  renameElecMeter: (id: string, label: string) => Promise<void>
  orders: H.ChargeOrder[]
  refreshElec: () => Promise<void>
  room: ElecRoom
  setRoom: (room: ElecRoom) => Promise<void>
  chargeUser: Record<string, unknown> | null
  provider: UtilityProviderId
  setProvider: (provider: UtilityProviderId) => Promise<void>
  life798: L.Life798Session | null
  life798Captcha: L.Life798Captcha | null
  life798Devices: L.Life798Device[]
  /** 当前账号手动设置的 798 设备类型（覆盖自动识别） */
  life798KindOverrides: Record<string, L.Life798WaterKind>
  setLife798DeviceKind: (deviceId: string, kind: L.Life798WaterKind | null) => Promise<void>
  life798Statuses: Record<string, boolean | null | undefined>
  life798Wallet: L.Life798Wallet | null
  life798Bills: L.Life798Bill[]
  life798Stats: L.Life798Stats | null
  life798Active: Life798Active | null
  life798Loading: boolean
  life798Error: string | null
  clearLife798Error: () => void
  refreshLife798: () => Promise<void>
  requestLife798Captcha: () => Promise<void>
  sendLife798Code: (phone: string, imageCaptcha: string) => Promise<void>
  loginLife798: (phone: string, smsCode: string) => Promise<void>
  logoutLife798: () => Promise<void>
  addLife798Device: (deviceId: string) => Promise<void>
  removeLife798Device: (deviceId: string) => Promise<void>
  startLife798: (deviceId: string, kind: L.Life798WaterKind) => Promise<void>
  stopLife798: (deviceId: string, kind: L.Life798WaterKind) => Promise<void>
  /** 用户手动确认「我已关闭」：解除 798 的全局单活动锁 */
  dismissLife798Active: () => void
}

const UtilityContext = createContext<UtilityContextValue | null>(null)

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 写请求超时 / 网络异常 / 返回结构异常：结果未确认（设备可能已经动作） */
function isUncertainError(err: unknown): boolean {
  return err instanceof Error && /未确认|超时|网络异常|网络请求失败/.test(err.message)
}

function life798Message(err: unknown, fallback: string): string {
  if (err instanceof L.Life798Error && err.message) return err.message
  if (err instanceof Error && err.message) return err.message
  return fallback
}

export function UtilityProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false)
  const [qzhq, setQzhq] = useState<Q.QzhqSession | null>(null)
  const [hbeu, setHbeu] = useState<H.HbeuSession | null>(null)
  const [ehallLogged, setEhallLogged] = useState(false)
  const [devices, setDevices] = useState<Record<UtilitySlot, BoundDevice | null>>({
    shower: null,
    left: null,
    right: null,
  })
  const [statuses, setStatuses] = useState<Record<string, LiveStatus | undefined>>({})
  const [active, setActive] = useState<Partial<Record<UtilitySlot, ActiveWater>>>({})
  const [lastResult, setLastResult] = useState<WaterResult | null>(null)
  const [bills, setBills] = useState<Q.QzhqBill[]>([])
  const [billsLoading, setBillsLoading] = useState(false)
  const [qzhqError, setQzhqError] = useState<string | null>(null)
  const [card, setCard] = useState<CardInfo | null>(null)
  const [cardLoading, setCardLoading] = useState(false)
  const [cardError, setCardError] = useState<string | null>(null)
  const [elecMeters, setElecMeters] = useState<EM.ElecMeter[]>([])
  const [activeElecId, setActiveElecId] = useState('')
  const [elecDataById, setElecDataById] = useState<Record<string, EM.ElecData>>({})
  const [elecErrorsById, setElecErrorsById] = useState<Record<string, string>>({})
  const [elecLoading, setElecLoading] = useState(false)
  const [orders, setOrders] = useState<H.ChargeOrder[]>([])
  const [chargeUser, setChargeUser] = useState<Record<string, unknown> | null>(null)
  const [provider, setProviderState] = useState<UtilityProviderId>('qzhq')
  const [life798, setLife798] = useState<L.Life798Session | null>(null)
  const [life798Captcha, setLife798Captcha] = useState<L.Life798Captcha | null>(null)
  const [life798RawDevices, setLife798RawDevices] = useState<L.Life798Device[]>([])
  const [life798KindOverrides, setLife798KindOverrides] = useState<
    Record<string, Record<string, L.Life798WaterKind>>
  >({})
  const [life798Statuses, setLife798Statuses] = useState<Record<string, boolean | null | undefined>>({})
  const [life798Wallet, setLife798Wallet] = useState<L.Life798Wallet | null>(null)
  const [life798Bills, setLife798Bills] = useState<L.Life798Bill[]>([])
  const [life798Stats, setLife798Stats] = useState<L.Life798Stats | null>(null)
  const [life798Active, setLife798Active] = useState<Life798Active | null>(null)
  const [life798Loading, setLife798Loading] = useState(false)
  const [life798Error, setLife798Error] = useState<string | null>(null)

  const hbeuRef = useRef<H.HbeuSession | null>(null)
  const qzhqRef = useRef<Q.QzhqSession | null>(null)
  const life798Ref = useRef<L.Life798Session | null>(null)
  const life798CaptchaRef = useRef<L.Life798Captcha | null>(null)
  const life798ActiveRef = useRef<Life798Active | null>(null)
  const activeRef = useRef<Partial<Record<UtilitySlot, ActiveWater>>>({})
  const devicesRef = useRef(devices)
  const elecMetersRef = useRef<EM.ElecMeter[]>([])
  const activeElecIdRef = useRef('')
  const elecDataRef = useRef<Record<string, EM.ElecData>>({})
  const elecErrorsRef = useRef<Record<string, string>>({})
  // 只记录「刚关闭那一单的 timeIds」，同 timeIds 的旧状态才屏蔽；不再用 120s 时间窗
  const stopGuardsRef = useRef<Partial<Record<UtilitySlot, string>>>({})
  const uncertainRef = useRef<Partial<Record<UtilitySlot, number>>>({})
  const life798KindOverridesRef = useRef<Record<string, Record<string, L.Life798WaterKind>>>({})
  const life798CommandRef = useRef<'starting' | 'stopping' | null>(null)

  useEffect(() => {
    hbeuRef.current = hbeu
  }, [hbeu])
  useEffect(() => {
    qzhqRef.current = qzhq
  }, [qzhq])
  useEffect(() => {
    activeRef.current = active
  }, [active])
  useEffect(() => {
    devicesRef.current = devices
  }, [devices])
  useEffect(() => {
    life798CaptchaRef.current = life798Captcha
  }, [life798Captcha])
  useEffect(() => {
    life798ActiveRef.current = life798Active
  }, [life798Active])

  const activeElecMeter = useMemo(
    () => elecMeters.find((meter) => meter.id === activeElecId) ?? elecMeters[0] ?? null,
    [activeElecId, elecMeters],
  )
  const room: ElecRoom = activeElecMeter ? EM.elecRoomFromMeter(activeElecMeter) : defaultRoom()
  const elec: ElecData | null = activeElecMeter ? elecDataById[activeElecMeter.id] ?? null : null
  const elecError: string | null = activeElecMeter ? elecErrorsById[activeElecMeter.id] ?? null : null

  // 初始化：只读取本机已保存的登录态、设备绑定和电费房间
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [storedQ, storedH, storedDevices, storedRoom, storedEhall, storedProvider, storedLife798, storedMeters, storedKinds] =
        await Promise.all([
          AsyncStorage.getItem(QZHQ_KEY),
          AsyncStorage.getItem(HBEU_KEY),
          AsyncStorage.getItem(DEVICES_KEY),
          AsyncStorage.getItem(ROOM_KEY),
          AsyncStorage.getItem(EHALL_KEY),
          AsyncStorage.getItem(PROVIDER_KEY),
          L.loadLife798Session(),
          AsyncStorage.getItem(ELEC_METERS_KEY),
          AsyncStorage.getItem(LIFE798_KINDS_KEY),
        ])
      if (cancelled) return
      if (storedKinds) {
        try {
          const parsed = JSON.parse(storedKinds) as Record<string, Record<string, unknown>>
          const clean: Record<string, Record<string, L.Life798WaterKind>> = {}
          for (const [uid, map] of Object.entries(parsed || {})) {
            if (!map || typeof map !== 'object') continue
            const entry: Record<string, L.Life798WaterKind> = {}
            for (const [deviceId, kind] of Object.entries(map)) {
              if (kind === 'bath' || kind === 'drink') entry[deviceId] = kind
            }
            if (Object.keys(entry).length) clean[uid] = entry
          }
          life798KindOverridesRef.current = clean
          setLife798KindOverrides(clean)
        } catch {
          /* 忽略损坏的设备类型记忆 */
        }
      }
      setEhallLogged(storedEhall === '1')
      if (storedProvider === 'life798') setProviderState('life798')
      if (storedLife798) {
        life798Ref.current = storedLife798
        setLife798(storedLife798)
        setLife798Loading(true)
      }

      if (storedQ) {
        try {
          setQzhq(JSON.parse(storedQ) as Q.QzhqSession)
        } catch {
          setQzhq(null)
        }
      }
      if (storedH) {
        try {
          setHbeu(JSON.parse(storedH) as H.HbeuSession)
        } catch {
          setHbeu(null)
        }
      }
      if (storedDevices) {
        try {
          const parsed = JSON.parse(storedDevices) as Record<UtilitySlot, BoundDevice | null>
          setDevices({
            shower: parsed.shower ?? null,
            left: parsed.left ?? null,
            right: parsed.right ?? null,
          })
        } catch {
          setDevices({ shower: null, left: null, right: null })
        }
      }
      // 多电表状态：自动从旧版单房间存储（hgt.utility.room.v1）无损迁移
      const meterState = EM.hydrateElecMetersState(storedMeters, storedRoom)
      elecMetersRef.current = meterState.meters
      activeElecIdRef.current = meterState.activeId
      setElecMeters(meterState.meters)
      setActiveElecId(meterState.activeId)
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const updateActive = useCallback((slot: UtilitySlot, value: ActiveWater | null) => {
    const next = { ...activeRef.current }
    if (value) next[slot] = value
    else delete next[slot]
    activeRef.current = next
    setActive(next)
  }, [])

  const dismissWater = useCallback(
    (slot: UtilitySlot) => {
      const cur = activeRef.current[slot]
      if (cur?.phase === 'stopping') return
      if (cur?.timeIds) stopGuardsRef.current[slot] = cur.timeIds
      uncertainRef.current[slot] = 0
      updateActive(slot, null)
      setStatuses((prev) => ({
        ...prev,
        [slot]: { state: 'idle', message: '已在本机结束记录', at: Date.now() },
      }))
    },
    [updateActive],
  )

  const clearQzhqSession = useCallback(async () => {
    qzhqRef.current = null
    setQzhq(null)
    setBills([])
    setStatuses({})
    activeRef.current = {}
    setActive({})
    stopGuardsRef.current = {}
    uncertainRef.current = {}
    setQzhqError('趣智登录已过期，请重新登录。')
    await AsyncStorage.removeItem(QZHQ_KEY).catch(() => undefined)
  }, [])

  const sendCode = useCallback(async (phone: string) => {
    setQzhqError(null)
    await Q.sendQzhqCode(phone)
  }, [])

  const loginQzhq = useCallback(async (phone: string, code: string) => {
    setQzhqError(null)
    const session = await Q.smsLoginQzhq(phone, code)
    qzhqRef.current = session
    // 新会话不继承旧会话残留的进行中/待确认记录
    activeRef.current = {}
    setActive({})
    stopGuardsRef.current = {}
    uncertainRef.current = {}
    setQzhq(session)
    await AsyncStorage.setItem(QZHQ_KEY, JSON.stringify(session)).catch(() => undefined)
  }, [])

  const logoutQzhq = useCallback(async () => {
    qzhqRef.current = null
    setQzhq(null)
    setBills([])
    setStatuses({})
    activeRef.current = {}
    setActive({})
    stopGuardsRef.current = {}
    uncertainRef.current = {}
    setQzhqError(null)
    await AsyncStorage.removeItem(QZHQ_KEY).catch(() => undefined)
  }, [])

  const refreshBills = useCallback(async () => {
    const session = qzhqRef.current
    if (!session) return
    setBillsLoading(true)
    try {
      const list = await Q.fetchAllQzhqBills(session, 0)
      setBills(list)
    } catch (err) {
      if (err instanceof Q.QzhqError && err.code === 8) {
        await clearQzhqSession()
      }
    } finally {
      setBillsLoading(false)
    }
  }, [clearQzhqSession])

  useEffect(() => {
    if (!hydrated || !qzhq) return
    void refreshBills()
  }, [hydrated, qzhq, refreshBills])

  const runHbeu = useCallback(
    async <T,>(fn: (session: H.HbeuSession) => Promise<T>): Promise<T> => {
      const current = hbeuRef.current
      if (!current) throw new H.HbeuError('请先登录一卡通校园服务。', 401)
      try {
        return await fn(current)
      } catch (err) {
        if (err instanceof H.HbeuError && err.status === 401) {
          const latest = hbeuRef.current
          if (latest && latest.access_token !== current.access_token) {
            return await fn(latest)
          }
          const next = await H.refreshHbeuSession(current)
          if (next) {
            setHbeu(next)
            hbeuRef.current = next
            await AsyncStorage.setItem(HBEU_KEY, JSON.stringify(next)).catch(() => undefined)
            return await fn(next)
          }
          if (hbeuRef.current && hbeuRef.current.access_token !== current.access_token) {
            return await fn(hbeuRef.current)
          }
          setHbeu(null)
          hbeuRef.current = null
          await AsyncStorage.removeItem(HBEU_KEY).catch(() => undefined)
          setCard(null)
          elecDataRef.current = {}
          elecErrorsRef.current = {}
          setElecDataById({})
          setElecErrorsById({})
          setOrders([])
          setChargeUser(null)
          throw new H.HbeuError('一卡通校园服务登录已过期，请重新登录。', 401)
        }
        throw err
      }
    },
    [],
  )

  const refreshCard = useCallback(async () => {
    if (!hbeuRef.current) return
    setCardLoading(true)
    setCardError(null)
    try {
      const cards = await runHbeu((s) => H.fetchHbeuCards(s))
      const first = cards[0]
      if (first) {
        setCard({
          balance: H.cardBalance(first),
          account: first.account,
          name: first.name,
          cardName: first.card_name,
          lost: first.lostflag === 1,
        })
      } else {
        setCard(null)
      }
    } catch (err) {
      setCardError(err instanceof Error ? err.message : '一卡通余额获取失败')
    } finally {
      setCardLoading(false)
    }
  }, [runHbeu])

  const refreshElec = useCallback(async () => {
    if (!hbeuRef.current) return
    setElecLoading(true)
    const meters = elecMetersRef.current
    try {
      const [orderList, user, results] = await Promise.all([
        runHbeu((s) => H.fetchChargeOrders(s)).catch(() => [] as H.ChargeOrder[]),
        runHbeu((s) => H.fetchChargeUser(s)).catch(() => null),
        Promise.allSettled(
          meters.map(async (meter) => ({
            id: meter.id,
            data: {
              ...(await runHbeu((s) =>
                H.queryElectricity(s, {
                  xiaoqu: meter.xiaoqu,
                  loudong: meter.loudong,
                  room: meter.room,
                }),
              )),
              updatedAt: Date.now(),
            } as EM.ElecData,
          })),
        ),
      ])
      const outcomes: EM.MeterRefreshOutcome[] = []
      results.forEach((result, index) => {
        const meter = meters[index]
        if (!meter) return
        if (result.status === 'fulfilled') {
          outcomes.push({ id: result.value.id, data: result.value.data })
        } else {
          outcomes.push({
            id: meter.id,
            error: result.reason instanceof Error ? result.reason.message : '电费查询失败',
          })
        }
      })
      const merged = EM.mergeMeterRefreshResults(
        meters,
        elecDataRef.current,
        elecErrorsRef.current,
        outcomes,
      )
      elecDataRef.current = merged.dataById
      elecErrorsRef.current = merged.errorsById
      setElecDataById(merged.dataById)
      setElecErrorsById(merged.errorsById)
      setOrders(orderList)
      if (user) setChargeUser(user)
    } catch {
      /* 单表失败已在 mergeMeterRefreshResults 里保留旧读数并记录错误 */
    } finally {
      setElecLoading(false)
    }
  }, [runHbeu])

  const loginHbeu = useCallback(async (session: H.HbeuSession) => {
    setHbeu(session)
    hbeuRef.current = session
    setCardError(null)
    await AsyncStorage.setItem(HBEU_KEY, JSON.stringify(session)).catch(() => undefined)
  }, [])

  const logoutHbeu = useCallback(async () => {
    setHbeu(null)
    setCard(null)
    elecDataRef.current = {}
    elecErrorsRef.current = {}
    setElecDataById({})
    setElecErrorsById({})
    setOrders([])
    setChargeUser(null)
    setCardError(null)
    await AsyncStorage.removeItem(HBEU_KEY).catch(() => undefined)
  }, [])

  const loginEhall = useCallback(async () => {
    setEhallLogged(true)
    await AsyncStorage.setItem(EHALL_KEY, '1').catch(() => undefined)
  }, [])

  const logoutEhall = useCallback(async () => {
    setEhallLogged(false)
    await Promise.all([
      AsyncStorage.removeItem(EHALL_KEY).catch(() => undefined),
      clearDeepSeekSession().catch(() => undefined),
    ])
  }, [])

  useEffect(() => {
    if (!hydrated || !hbeu) return
    void refreshCard()
    void refreshElec()
  }, [hydrated, hbeu, refreshCard, refreshElec])

  const readElecState = useCallback(
    (): EM.ElecMetersState => ({
      meters: elecMetersRef.current,
      activeId: activeElecIdRef.current,
    }),
    [],
  )

  const commitElecState = useCallback((next: EM.ElecMetersState) => {
    elecMetersRef.current = next.meters
    activeElecIdRef.current = next.activeId
    setElecMeters(next.meters)
    setActiveElecId(next.activeId)
    void AsyncStorage.setItem(ELEC_METERS_KEY, JSON.stringify(next)).catch(() => undefined)
    // 旧版单房间存储同步写一份，降级旧版本时还能读到当前选中的房间
    const active = next.meters.find((meter) => meter.id === next.activeId) ?? next.meters[0]
    if (active) {
      void AsyncStorage.setItem(ROOM_KEY, JSON.stringify(EM.elecRoomFromMeter(active))).catch(
        () => undefined,
      )
    }
  }, [])

  const setRoom = useCallback(
    async (next: ElecRoom) => {
      const prev = readElecState()
      // 已有电表时替换当前这块表（切换房间）；没有则新增
      const result = EM.upsertElecMeter(prev, next, prev.meters.length ? 'replace' : 'add')
      if (result.meter) commitElecState(result.state)
      await refreshElec()
    },
    [commitElecState, readElecState, refreshElec],
  )

  const selectElecMeter = useCallback(
    async (id: string) => {
      const prev = readElecState()
      const next = EM.selectElecMeter(prev, id)
      if (next === prev) return
      commitElecState(next)
      if (!elecDataRef.current[id]) await refreshElec()
    },
    [commitElecState, readElecState, refreshElec],
  )

  const addElecMeter = useCallback(
    async (nextRoom: ElecRoom, label?: string) => {
      const prev = readElecState()
      const result = EM.upsertElecMeter(prev, nextRoom, 'add', { label })
      if (result.meter && (result.status === 'added' || result.status === 'updated')) {
        commitElecState(result.state)
        await refreshElec()
      }
      return result.status
    },
    [commitElecState, readElecState, refreshElec],
  )

  const removeElecMeter = useCallback(
    async (id: string) => {
      const prev = readElecState()
      const next = EM.removeElecMeter(prev, id)
      if (next === prev) return
      commitElecState(next)
      const nextData = { ...elecDataRef.current }
      delete nextData[id]
      elecDataRef.current = nextData
      setElecDataById(nextData)
      const nextErrors = { ...elecErrorsRef.current }
      delete nextErrors[id]
      elecErrorsRef.current = nextErrors
      setElecErrorsById(nextErrors)
    },
    [commitElecState, readElecState],
  )

  const renameElecMeter = useCallback(
    async (id: string, label: string) => {
      const prev = readElecState()
      const next = EM.renameElecMeter(prev, id, label)
      if (next === prev) return
      commitElecState(next)
    },
    [commitElecState, readElecState],
  )

  const clearLife798SessionState = useCallback(async (message: string | null = null) => {
    const uid = life798Ref.current?.uid
    life798Ref.current = null
    life798ActiveRef.current = null
    life798CommandRef.current = null
    setLife798(null)
    setLife798RawDevices([])
    setLife798Statuses({})
    setLife798Wallet(null)
    setLife798Bills([])
    setLife798Stats(null)
    setLife798Active(null)
    setLife798Error(message)
    // 退出当前账号时清掉它的设备类型记忆，避免换号串用
    if (uid && life798KindOverridesRef.current[uid]) {
      const next = { ...life798KindOverridesRef.current }
      delete next[uid]
      life798KindOverridesRef.current = next
      setLife798KindOverrides(next)
      void AsyncStorage.setItem(LIFE798_KINDS_KEY, JSON.stringify(next)).catch(() => undefined)
    }
    await L.clearLife798Session()
  }, [])

  const refreshLife798 = useCallback(async () => {
    const session = life798Ref.current
    if (!session) return
    setLife798Loading(true)
    try {
      const [devices, walletResult, billsResult] = await Promise.all([
        L.fetchLife798Devices(session),
        L.fetchLife798Wallet(session).catch(() => null),
        L.fetchLife798Bills(session).catch(() => null),
      ])
      if (life798Ref.current?.token !== session.token) return
      setLife798RawDevices(devices)
      // 清理已不在收藏列表里的设备类型记忆
      const overrides = life798KindOverridesRef.current[session.uid]
      if (overrides && Object.keys(overrides).length) {
        const valid = new Set(devices.map((item) => item.id))
        const kept: Record<string, L.Life798WaterKind> = {}
        for (const [id, kind] of Object.entries(overrides)) if (valid.has(id)) kept[id] = kind
        if (Object.keys(kept).length !== Object.keys(overrides).length) {
          const next = { ...life798KindOverridesRef.current }
          if (Object.keys(kept).length) next[session.uid] = kept
          else delete next[session.uid]
          life798KindOverridesRef.current = next
          setLife798KindOverrides(next)
          void AsyncStorage.setItem(LIFE798_KINDS_KEY, JSON.stringify(next)).catch(() => undefined)
        }
      }
      setLife798Wallet(walletResult)
      if (billsResult) {
        setLife798Bills(billsResult.bills)
        setLife798Stats(billsResult.stats)
      }
      setLife798Error(null)
      const uidOverrides = life798KindOverridesRef.current[session.uid] ?? EMPTY_LIFE798_KINDS
      const statusTargets = devices
        .filter((item) => (uidOverrides[item.id] ?? item.kind) !== 'drink')
        .slice(0, 8)
      if (statusTargets.length) {
        const entries = await Promise.all(
          statusTargets.map(async (device) => {
            try {
              const status = await L.fetchLife798DeviceStatus(session, device.id)
              return [device.id, status.idle] as const
            } catch {
              return [device.id, undefined] as const
            }
          }),
        )
        if (life798Ref.current?.token !== session.token) return
        setLife798Statuses((prev) => {
          const next = { ...prev }
          for (const [id, idle] of entries) next[id] = idle
          return next
        })
      }
    } catch (err) {
      if (err instanceof L.Life798Error && err.authInvalid) {
        await clearLife798SessionState(err.message)
        return
      }
      setLife798Error(life798Message(err, '慧生活798 数据刷新失败，请稍后重试。'))
    } finally {
      setLife798Loading(false)
    }
  }, [clearLife798SessionState])

  useEffect(() => {
    if (!hydrated || !life798) return
    void refreshLife798()
  }, [hydrated, life798, refreshLife798])

  /** 手动设置（或恢复自动识别：kind=null）某台 798 设备的类型，按账号分区保存在本机 */
  const setLife798DeviceKind = useCallback(
    async (deviceId: string, kind: L.Life798WaterKind | null) => {
      const uid = life798Ref.current?.uid
      if (!uid) return
      const current = { ...(life798KindOverridesRef.current[uid] ?? {}) }
      if (kind) current[deviceId] = kind
      else delete current[deviceId]
      const next = { ...life798KindOverridesRef.current }
      if (Object.keys(current).length) next[uid] = current
      else delete next[uid]
      life798KindOverridesRef.current = next
      setLife798KindOverrides(next)
      await AsyncStorage.setItem(LIFE798_KINDS_KEY, JSON.stringify(next)).catch(() => undefined)
    },
    [],
  )

  const currentUid = life798?.uid ?? ''
  const currentKindOverrides = life798KindOverrides[currentUid] ?? EMPTY_LIFE798_KINDS
  // 设备最终类型优先级：手动设置 > 自动识别（字段/名称）> 账单历史反推 > 未识别（unknown）
  const life798Devices = useMemo<L.Life798Device[]>(() => {
    const billKinds: Record<string, L.Life798WaterKind> = {}
    for (const bill of life798Bills) {
      if (bill.deviceId && !billKinds[bill.deviceId]) billKinds[bill.deviceId] = bill.kind
    }
    return life798RawDevices.map((device) => {
      if (device.kind !== 'unknown') return device
      const manual = currentKindOverrides[device.id]
      if (manual) return { ...device, kind: manual }
      const fromBill = billKinds[device.id]
      if (fromBill) return { ...device, kind: fromBill }
      return device
    })
  }, [life798RawDevices, life798Bills, currentKindOverrides])

  const setProvider = useCallback(async (next: UtilityProviderId) => {
    setProviderState(next)
    await AsyncStorage.setItem(PROVIDER_KEY, next).catch(() => undefined)
    if (next === 'life798' && life798Ref.current) void refreshLife798()
  }, [refreshLife798])

  const requestLife798Captcha = useCallback(async () => {
    setLife798Error(null)
    const captcha = await L.fetchLife798Captcha()
    life798CaptchaRef.current = captcha
    setLife798Captcha(captcha)
  }, [])

  const sendLife798Code = useCallback(async (phone: string, imageCaptcha: string) => {
    const captcha = life798CaptchaRef.current
    if (!captcha) throw new L.Life798Error('请先获取图形验证码')
    await L.sendLife798SmsCode({ doubleRandom: captcha.doubleRandom, imageCaptcha, phone })
  }, [])

  const loginLife798 = useCallback(async (phone: string, smsCode: string) => {
    setLife798Error(null)
    const session = await L.loginLife798(phone, smsCode)
    life798Ref.current = session
    setLife798(session)
    setLife798Loading(true)
    await L.saveLife798Session(session)
  }, [])

  const logoutLife798 = useCallback(async () => {
    await clearLife798SessionState(null)
  }, [clearLife798SessionState])

  const clearLife798Error = useCallback(() => setLife798Error(null), [])

  const addLife798Device = useCallback(
    async (deviceId: string) => {
      const session = life798Ref.current
      if (!session) throw new L.Life798Error('请先登录慧生活798。')
      const id = deviceId.trim()
      if (!id) throw new L.Life798Error('请输入设备编号')
      try {
        await L.setLife798Favorite(session, id, false)
        await refreshLife798()
      } catch (err) {
        if (err instanceof L.Life798Error && err.authInvalid) {
          await clearLife798SessionState(err.message)
        }
        throw err
      }
    },
    [clearLife798SessionState, refreshLife798],
  )

  const removeLife798Device = useCallback(
    async (deviceId: string) => {
      const session = life798Ref.current
      if (!session) throw new L.Life798Error('请先登录慧生活798。')
      if (life798ActiveRef.current?.deviceId === deviceId) {
        throw new L.Life798Error('设备正在使用中，请先停止后再移除。')
      }
      try {
        await L.setLife798Favorite(session, deviceId, true)
        await setLife798DeviceKind(deviceId, null)
        await refreshLife798()
      } catch (err) {
        if (err instanceof L.Life798Error && err.authInvalid) {
          await clearLife798SessionState(err.message)
        }
        throw err
      }
    },
    [clearLife798SessionState, refreshLife798, setLife798DeviceKind],
  )

  const clearLife798Active = useCallback(() => {
    life798ActiveRef.current = null
    setLife798Active(null)
  }, [])

  const dismissLife798Active = useCallback(() => {
    if (life798CommandRef.current) return
    const active = life798ActiveRef.current
    life798ActiveRef.current = null
    setLife798Active(null)
    if (active) {
      setLife798Statuses((prev) => ({ ...prev, [active.deviceId]: true }))
    }
    setTimeout(() => {
      void refreshLife798()
    }, 800)
  }, [refreshLife798])

  const startLife798 = useCallback(
    async (deviceId: string, kind: L.Life798WaterKind) => {
      const session = life798Ref.current
      if (!session) throw new L.Life798Error('请先登录慧生活798。')
      if (life798CommandRef.current) throw new L.Life798Error('正在处理中，请稍候再试。')
      if (life798ActiveRef.current) {
        if (life798ActiveRef.current.deviceId === deviceId) {
          throw new L.Life798Error('这台设备正在使用中，请先停止。')
        }
        throw new L.Life798Error('另一台设备正在使用中，如已停水稍等几秒会自动解除。')
      }
      life798CommandRef.current = 'starting'
      try {
        await L.startLife798Device(session, deviceId, kind)
        const active: Life798Active = { deviceId, kind, startedAt: Date.now() }
        life798ActiveRef.current = active
        setLife798Active(active)
        setLife798Statuses((prev) => ({ ...prev, [deviceId]: false }))
      } catch (err) {
        if (err instanceof L.Life798Error && err.authInvalid) {
          await clearLife798SessionState(err.message)
        }
        throw err
      } finally {
        life798CommandRef.current = null
      }
    },
    [clearLife798SessionState],
  )

  const stopLife798 = useCallback(
    async (deviceId: string, kind: L.Life798WaterKind) => {
      const session = life798Ref.current
      if (!session) throw new L.Life798Error('请先登录慧生活798。')
      if (life798CommandRef.current) throw new L.Life798Error('正在处理中，请稍候再试。')
      life798CommandRef.current = 'stopping'
      try {
        await L.stopLife798Device(session, deviceId, kind)
        clearLife798Active()
        setLife798Statuses((prev) => ({ ...prev, [deviceId]: true }))
        setTimeout(() => {
          void refreshLife798()
        }, 1800)
      } catch (err) {
        if (err instanceof L.Life798Error && err.authInvalid) {
          await clearLife798SessionState(err.message)
        }
        throw err
      } finally {
        life798CommandRef.current = null
      }
    },
    [clearLife798Active, clearLife798SessionState, refreshLife798],
  )

  // 798 进行中会话对账：洗浴与饮水一视同仁；idle:null / 接口异常也计入；超过最大时长强制解除，
  // 不再出现「设备早停了但全局锁一直卡着、其他设备都不能用」
  useEffect(() => {
    if (!hydrated || !life798 || !life798Active) return undefined
    const active = life798Active
    const session = life798
    let cancelled = false
    let idleStreak = 0
    let uncertainStreak = 0
    const isBath = active.kind === 'bath'
    const maxMs = isBath ? 90 * 60 * 1000 : 15 * 60 * 1000
    const idleNeeded = isBath ? 2 : 4
    const minElapsed = isBath ? 10000 : 45000
    const finish = () => {
      if (life798ActiveRef.current !== active) return
      life798ActiveRef.current = null
      setLife798Active(null)
      setTimeout(() => {
        void refreshLife798()
      }, 1200)
    }
    const check = async () => {
      if (cancelled || life798ActiveRef.current !== active) return
      if (life798Ref.current?.token !== session.token) return
      const elapsed = Date.now() - active.startedAt
      if (elapsed > maxMs) {
        finish()
        return
      }
      try {
        const status = await L.fetchLife798DeviceStatus(session, active.deviceId)
        if (cancelled || life798ActiveRef.current !== active) return
        if (status.idle === null) {
          uncertainStreak += 1
          idleStreak = 0
        } else {
          uncertainStreak = 0
          setLife798Statuses((prev) => ({ ...prev, [active.deviceId]: status.idle }))
          if (status.idle) idleStreak += 1
          else idleStreak = 0
        }
        if ((status.idle === true && idleStreak >= idleNeeded && elapsed > minElapsed) || uncertainStreak >= 3) {
          finish()
        }
      } catch (err) {
        if (cancelled || life798ActiveRef.current !== active) return
        if (err instanceof L.Life798Error && err.authInvalid) {
          await clearLife798SessionState(err.message)
          return
        }
        uncertainStreak += 1
        if (uncertainStreak >= 4) finish()
      }
    }
    void check()
    const timer = setInterval(() => {
      void check()
    }, 7000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [hydrated, life798, life798Active, refreshLife798, clearLife798SessionState])

  const refreshStatus = useCallback(
    async (slot: UtilitySlot) => {
      const device = devicesRef.current[slot]
      const session = qzhqRef.current
      if (!device) return
      if (!session) {
        setStatuses((prev) => ({
          ...prev,
          [slot]: { state: 'unknown', message: '请先登录趣智账号', at: Date.now() },
        }))
        return
      }
      try {
        const rawStatus = await Q.fetchQzhqDeviceStatus(device.snCode, session)
        // 请求在途期间会话或绑定变了：丢弃这次结果
        if (qzhqRef.current !== session) return
        if (devicesRef.current[slot]?.snCode !== device.snCode) return
        const guardTimeIds = stopGuardsRef.current[slot]
        let raw = rawStatus
        if (rawStatus.state === 'mine' && guardTimeIds && rawStatus.timeIds === guardTimeIds) {
          // 刚关闭的那一单：服务端延迟收敛时当作空闲，不重建 active；只按 timeIds 匹配
          raw = { ...rawStatus, state: 'idle', timeIds: undefined }
        } else if (rawStatus.state === 'mine' && guardTimeIds) {
          delete stopGuardsRef.current[slot]
        }
        const currentActive = activeRef.current[slot]
        if (raw.state === 'mine') {
          uncertainRef.current[slot] = 0
          if (!currentActive) {
            updateActive(slot, {
              slot,
              snCode: device.snCode,
              timeIds: raw.timeIds,
              startedAt: Date.now(),
              phase: 'running',
            })
          } else if (
            (currentActive.phase === 'running' || currentActive.phase === 'unverified') &&
            raw.timeIds &&
            raw.timeIds !== currentActive.timeIds
          ) {
            updateActive(slot, { ...currentActive, timeIds: raw.timeIds, phase: 'running' })
          }
        } else if (raw.state === 'idle') {
          uncertainRef.current[slot] = 0
          if (
            currentActive &&
            (currentActive.phase === 'running' ||
              currentActive.phase === 'unverified' ||
              currentActive.phase === 'stopping')
          ) {
            // 服务端明确空闲：不管 timeIds 对不对得上，都说明水已停
            updateActive(slot, null)
          }
        } else if (currentActive) {
          // busy（非本人）/ offline：不再让本地 running 永远压过服务端事实；
          // 连续多次仍看不到「本人正在使用」就自动释放（或超过 180 分钟硬上限）
          const streak = (uncertainRef.current[slot] ?? 0) + 1
          uncertainRef.current[slot] = streak
          const maxMs = 180 * 60 * 1000
          if (streak >= 4 || Date.now() - currentActive.startedAt > maxMs) {
            if (currentActive.phase === 'running' || currentActive.phase === 'unverified') {
              uncertainRef.current[slot] = 0
              updateActive(slot, null)
            }
          }
        }
        setStatuses((prev) => ({
          ...prev,
          [slot]: {
            state: raw.state,
            message: raw.message,
            timeIds: raw.timeIds,
            perMoney: raw.perMoney,
            at: Date.now(),
          },
        }))
      } catch (err) {
        if (err instanceof Q.QzhqError && err.code === 8) {
          await clearQzhqSession()
          return
        }
        if (qzhqRef.current !== session) return
        const currentActive = activeRef.current[slot]
        if (currentActive && (currentActive.phase === 'running' || currentActive.phase === 'unverified')) {
          const streak = (uncertainRef.current[slot] ?? 0) + 1
          uncertainRef.current[slot] = streak
          if (streak >= 5 || Date.now() - currentActive.startedAt > 180 * 60 * 1000) {
            uncertainRef.current[slot] = 0
            updateActive(slot, null)
          }
        }
        setStatuses((prev) => ({
          ...prev,
          [slot]: {
            state: 'unknown',
            message: err instanceof Error ? err.message : '状态查询失败',
            at: Date.now(),
          },
        }))
      }
    },
    [clearQzhqSession, updateActive],
  )

  const refreshAllStatuses = useCallback(async () => {
    const slots: UtilitySlot[] = ['shower', 'left', 'right']
    await Promise.all(
      slots
        .filter((slot) => Boolean(devicesRef.current[slot]))
        .map((slot) => refreshStatus(slot)),
    )
  }, [refreshStatus])

  useEffect(() => {
    if (!hydrated || !qzhq) return
    void refreshAllStatuses()
  }, [hydrated, qzhq, refreshAllStatuses])

  // 进行中的趣智会话由 Provider 统一对账（不再依赖水电页聚焦）：切 tab / 切 798 / 回前台都会收敛
  useEffect(() => {
    if (!hydrated || !qzhq) return undefined
    const slots = (Object.keys(active) as UtilitySlot[]).filter((slot) => Boolean(active[slot]))
    if (!slots.length) return undefined
    const check = () => {
      for (const slot of slots) void refreshStatus(slot)
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check()
    })
    const timer = setInterval(check, 7000)
    return () => {
      subscription.remove()
      clearInterval(timer)
    }
  }, [hydrated, qzhq, active, refreshStatus])

  const persistDevices = useCallback(
    async (next: Record<UtilitySlot, BoundDevice | null>) => {
      setDevices(next)
      devicesRef.current = next
      await AsyncStorage.setItem(DEVICES_KEY, JSON.stringify(next)).catch(() => undefined)
    },
    [],
  )

  const bindDevice = useCallback(
    async (slot: UtilitySlot, qrText: string): Promise<BoundDevice> => {
      const session = qzhqRef.current
      if (!session) throw new Q.QzhqError('请先登录趣智账号，再扫码绑定设备。', 8)
      const parsed = Q.parseQzhqQr(qrText)
      if (!parsed) {
        throw new Q.QzhqError('不是趣智设备二维码（应以 KLCXKJ-Water 开头）。')
      }
      const info = await Q.findQzhqDevice(parsed.mac, session)
      if (!info) throw new Q.QzhqError('没有找到这台设备，请确认二维码是否为宿舍水表/饮水机。')
      const meta = SLOT_META[slot]
      const isShowerMeter = info.Dsbtypeid === 4
      const isDispenser = info.Dsbtypeid === 5
      if (meta.kind === 'shower' && !isShowerMeter) {
        throw new Q.QzhqError('这是饮水机二维码，请到「饮用水」里绑定。')
      }
      if (meta.kind === 'dispenser' && !isDispenser) {
        throw new Q.QzhqError('这是热水表二维码，请到「宿舍用水」里绑定。')
      }
      const current = devicesRef.current
      const keys: UtilitySlot[] = ['shower', 'left', 'right']
      for (const key of keys) {
        if (key !== slot && current[key]?.snCode === info.snCode) {
          throw new Q.QzhqError(
            `这台设备已绑定在「${SLOT_META[key].title}」，请先解绑后再绑定。`,
          )
        }
      }
      const location =
        [info.LDName, info.LCName, info.FJName].filter(Boolean).join(' · ') ||
        info.DevDescript ||
        '趣智设备'
      const bound: BoundDevice = {
        slot,
        kind: meta.kind,
        snCode: info.snCode,
        mac: info.devMac || parsed.mac,
        name: `${meta.title}${info.FJName ? ` · ${info.FJName}` : ''}`,
        location,
        room: info.FJName,
        dsbType: info.Dsbtypeid,
        boundAt: Date.now(),
      }
      await persistDevices({ ...current, [slot]: bound })
      void refreshStatus(slot)
      return bound
    },
    [persistDevices, refreshStatus],
  )

  const unbindDevice = useCallback(
    async (slot: UtilitySlot) => {
      if (activeRef.current[slot]) {
        throw new Q.QzhqError('设备正在使用中，请先停止用水后再解绑。')
      }
      const current = devicesRef.current
      await persistDevices({ ...current, [slot]: null })
      setStatuses((prev) => ({ ...prev, [slot]: undefined }))
    },
    [persistDevices],
  )

  const renameDevice = useCallback(
    async (slot: UtilitySlot, name: string) => {
      const current = devicesRef.current
      const device = current[slot]
      if (!device) return
      const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 16)
      await persistDevices({
        ...current,
        [slot]: { ...device, customName: trimmed || undefined },
      })
    },
    [persistDevices],
  )

  const startWater = useCallback(
    async (slot: UtilitySlot) => {
      const session = qzhqRef.current
      if (!session) throw new Q.QzhqError('请先登录趣智账号。', 8)
      const device = devicesRef.current[slot]
      if (!device) throw new Q.QzhqError('请先扫码绑定设备。')
      const existing = activeRef.current[slot]
      if (existing) {
        if (existing.phase === 'starting') return
        if (existing.phase === 'running' || existing.phase === 'stopping') return
        // unverified：用户再次点开始，视为放弃旧记录
      }
      delete stopGuardsRef.current[slot]
      uncertainRef.current[slot] = 0
      const startedAt = Date.now()
      setLastResult(null)
      updateActive(slot, { slot, snCode: device.snCode, startedAt, phase: 'starting' })
      try {
        try {
          await Q.startQzhqWater(device.snCode, session)
        } catch (err) {
          if (err instanceof Q.QzhqError && err.code === 8) {
            await clearQzhqSession()
            throw err
          }
          if (isUncertainError(err)) {
            // 写请求超时/网络异常：设备可能已经出水，保留「待确认」状态让用户停止或标记已关闭
            updateActive(slot, { slot, snCode: device.snCode, startedAt, phase: 'unverified' })
            void refreshStatus(slot)
          }
          throw err
        }
        let timeIds: string | undefined
        let lastStatusError: Q.QzhqError | null = null
        const deadline = Date.now() + 25000
        for (let i = 0; i < 12 && Date.now() < deadline; i += 1) {
          await sleep(i === 0 ? 800 : 1300)
          try {
            const raw = await Q.fetchQzhqDeviceStatus(device.snCode, session)
            if (raw.state === 'mine' && raw.timeIds) {
              timeIds = raw.timeIds
              setStatuses((prev) => ({
                ...prev,
                [slot]: { state: 'mine', timeIds, perMoney: raw.perMoney, at: Date.now() },
              }))
              break
            }
            if (raw.state === 'busy') {
              lastStatusError = new Q.QzhqError('设备正在被他人使用，请稍后再试。')
              break
            }
            if (raw.state === 'idle' && i >= 6) {
              lastStatusError = new Q.QzhqError('设备没有启动，请稍后再试。')
              break
            }
          } catch (err) {
            if (err instanceof Q.QzhqError && err.code === 8) {
              await clearQzhqSession()
              throw err
            }
            // 状态查询异常/未知码：不当成空闲，继续重试
            lastStatusError = null
          }
        }
        if (!timeIds) {
          if (lastStatusError && /没有启动/.test(lastStatusError.message)) {
            updateActive(slot, null)
            throw lastStatusError
          }
          updateActive(slot, { slot, snCode: device.snCode, startedAt, phase: 'unverified' })
          void refreshStatus(slot)
          if (lastStatusError) throw lastStatusError
          throw new Q.QzhqError('开启结果未确认，请点刷新查看；如已出水可直接停止或点「我已关闭」。')
        }
        uncertainRef.current[slot] = 0
        delete stopGuardsRef.current[slot]
        updateActive(slot, { slot, snCode: device.snCode, startedAt, timeIds, phase: 'running' })
      } catch (err) {
        const cur = activeRef.current[slot]
        if (cur && cur.phase === 'starting') {
          updateActive(slot, null)
          void refreshStatus(slot)
        }
        throw err
      }
    },
    [clearQzhqSession, refreshStatus, updateActive],
  )

  const stopWater = useCallback(
    async (slot: UtilitySlot): Promise<WaterResult> => {
      const session = qzhqRef.current
      if (!session) throw new Q.QzhqError('请先登录趣智账号。', 8)
      const device = devicesRef.current[slot]
      if (!device) throw new Q.QzhqError('设备未绑定。')
      const currentActive = activeRef.current[slot]
      const startedAt = currentActive?.startedAt ?? Date.now()
      let timeIds = currentActive?.timeIds
      if (!timeIds) {
        let raw: Q.QzhqDeviceStatus
        try {
          raw = await Q.fetchQzhqDeviceStatus(device.snCode, session)
        } catch (err) {
          if (err instanceof Q.QzhqError && err.code === 8) await clearQzhqSession()
          throw err
        }
        if (raw.state === 'mine' && raw.timeIds) {
          timeIds = raw.timeIds
        } else if (raw.state === 'idle') {
          // 服务端确认已空闲：直接结束本地记录（费用未知）
          const finishedAt = Date.now()
          uncertainRef.current[slot] = 0
          updateActive(slot, null)
          setStatuses((prev) => ({ ...prev, [slot]: { state: 'idle', at: finishedAt } }))
          const result: WaterResult = {
            slot,
            amount: null,
            durationSeconds: Math.max(0, Math.round((finishedAt - startedAt) / 1000)),
            at: finishedAt,
          }
          setLastResult(result)
          return result
        } else {
          throw new Q.QzhqError('暂时无法确认订单信息，请稍后刷新再试。')
        }
      }
      if (!timeIds) throw new Q.QzhqError('没有找到进行中的订单，请刷新状态。')
      uncertainRef.current[slot] = 0
      updateActive(slot, { slot, snCode: device.snCode, startedAt, timeIds, phase: 'stopping' })
      const restoreRunning = () =>
        updateActive(slot, { slot, snCode: device.snCode, startedAt, timeIds, phase: 'running' })
      try {
        await Q.closeQzhqOrder(device.snCode, timeIds, session)
      } catch (err) {
        if (err instanceof Q.QzhqError && err.code === 8) {
          await clearQzhqSession()
          throw err
        }
        // 关闭指令未确认：恢复「运行中」保留停止入口，下次再试
        restoreRunning()
        throw err
      }
      // 等待设备确认关闭（总时限约 16 秒）
      let confirmed = false
      const confirmDeadline = Date.now() + 16000
      for (let i = 0; i < 16 && Date.now() < confirmDeadline; i += 1) {
        await sleep(i === 0 ? 300 : i < 6 ? 500 : 900)
        const [rstRes, statusRes] = await Promise.allSettled([
          Q.fetchQzhqCloseOrderRst(device.snCode, timeIds, session),
          Q.fetchQzhqDeviceStatus(device.snCode, session),
        ])
        if (rstRes.status === 'fulfilled' && rstRes.value.closed) {
          confirmed = true
          break
        }
        if (statusRes.status === 'fulfilled' && statusRes.value.state === 'idle') {
          confirmed = true
          break
        }
        const authErr =
          rstRes.status === 'rejected' &&
          rstRes.reason instanceof Q.QzhqError &&
          rstRes.reason.code === 8
            ? rstRes.reason
            : statusRes.status === 'rejected' &&
                statusRes.reason instanceof Q.QzhqError &&
                statusRes.reason.code === 8
              ? statusRes.reason
              : null
        if (authErr) {
          await clearQzhqSession()
          throw authErr
        }
      }
      if (!confirmed) {
        restoreRunning()
        void refreshStatus(slot)
        throw new Q.QzhqError('未确认设备已关闭，请稍后重试停止，或点击「我已关闭」。')
      }
      // 已确认关闭：先结束本地会话；费用查询失败不影响状态，只把金额标为待确认
      const finishedAt = Date.now()
      stopGuardsRef.current[slot] = timeIds
      uncertainRef.current[slot] = 0
      updateActive(slot, null)
      setStatuses((prev) => ({ ...prev, [slot]: { state: 'idle', at: finishedAt } }))
      let amount: number | null = null
      let fishTime: string | undefined
      for (let i = 0; i < 8; i += 1) {
        await sleep(i === 0 ? 180 : 700)
        try {
          const consume = await Q.fetchQzhqConsume(device.snCode, timeIds, session)
          fishTime = consume.fishTime ?? fishTime
          if (consume.upMoney > 0) {
            amount = Math.round(consume.upMoney) / 1000
            break
          }
          if (consume.fishTime && i >= 2) {
            amount = 0
            break
          }
        } catch (err) {
          if (err instanceof Q.QzhqError && err.code === 8) {
            await clearQzhqSession()
            break
          }
        }
      }
      const result: WaterResult = {
        slot,
        amount,
        durationSeconds: Math.max(0, Math.round((finishedAt - startedAt) / 1000)),
        fishTime,
        at: finishedAt,
      }
      setLastResult(result)
      void refreshBills()
      return result
    },
    [clearQzhqSession, refreshBills, refreshStatus, updateActive],
  )

  const clearLastResult = useCallback(() => setLastResult(null), [])

  const value = useMemo<UtilityContextValue>(
    () => ({
      hydrated,
      qzhq,
      hbeu,
      ehallLogged,
      devices,
      statuses,
      active,
      lastResult,
      bills,
      billsLoading,
      qzhqError,
      sendCode,
      loginQzhq,
      logoutQzhq,
      loginHbeu,
      logoutHbeu,
      loginEhall,
      logoutEhall,
      refreshStatus,
      refreshAllStatuses,
      dismissWater,
      bindDevice,
      unbindDevice,
      renameDevice,
      startWater,
      stopWater,
      refreshBills,
      clearLastResult,
      card,
      cardLoading,
      cardError,
      refreshCard,
      elec,
      elecLoading,
      elecError,
      elecMeters,
      activeElecId,
      elecDataById,
      elecErrorsById,
      selectElecMeter,
      addElecMeter,
      removeElecMeter,
      renameElecMeter,
      orders,
      refreshElec,
      room,
      setRoom,
      chargeUser,
      provider,
      setProvider,
      life798,
      life798Captcha,
      life798Devices,
      life798KindOverrides: currentKindOverrides,
      setLife798DeviceKind,
      life798Statuses,
      life798Wallet,
      life798Bills,
      life798Stats,
      life798Active,
      life798Loading,
      life798Error,
      clearLife798Error,
      refreshLife798,
      requestLife798Captcha,
      sendLife798Code,
      loginLife798,
      logoutLife798,
      addLife798Device,
      removeLife798Device,
      startLife798,
      stopLife798,
      dismissLife798Active,
    }),
    [
      hydrated,
      qzhq,
      hbeu,
      ehallLogged,
      devices,
      statuses,
      active,
      lastResult,
      bills,
      billsLoading,
      qzhqError,
      sendCode,
      loginQzhq,
      logoutQzhq,
      loginHbeu,
      logoutHbeu,
      loginEhall,
      logoutEhall,
      refreshStatus,
      refreshAllStatuses,
      dismissWater,
      bindDevice,
      unbindDevice,
      renameDevice,
      startWater,
      stopWater,
      refreshBills,
      clearLastResult,
      card,
      cardLoading,
      cardError,
      refreshCard,
      elec,
      elecLoading,
      elecError,
      elecMeters,
      activeElecId,
      elecDataById,
      elecErrorsById,
      selectElecMeter,
      addElecMeter,
      removeElecMeter,
      renameElecMeter,
      orders,
      refreshElec,
      room,
      setRoom,
      chargeUser,
      provider,
      setProvider,
      life798,
      life798Captcha,
      life798Devices,
      currentKindOverrides,
      setLife798DeviceKind,
      life798Statuses,
      life798Wallet,
      life798Bills,
      life798Stats,
      life798Active,
      life798Loading,
      life798Error,
      clearLife798Error,
      refreshLife798,
      requestLife798Captcha,
      sendLife798Code,
      loginLife798,
      logoutLife798,
      addLife798Device,
      removeLife798Device,
      startLife798,
      stopLife798,
      dismissLife798Active,
    ],
  )

  return <UtilityContext.Provider value={value}>{children}</UtilityContext.Provider>
}

export function useUtility(): UtilityContextValue {
  const ctx = useContext(UtilityContext)
  if (!ctx) throw new Error('useUtility must be used within UtilityProvider')
  return ctx
}
