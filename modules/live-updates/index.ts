import { requireOptionalNativeModule } from 'expo-modules-core'

export interface NativeLiveStatus {
  /** 是否支持 Android 16（API 36）的 Live Updates（状态栏胶囊 + ProgressStyle） */
  supported: boolean
  sdkInt: number
  /** 系统层面是否允许本应用发通知 */
  notificationsEnabled: boolean
  /** 是否允许提升为「进行中」的实时动态（canPostPromotedNotifications） */
  canPromote: boolean
}

export interface NativeLivePayload {
  id: number
  title: string
  text: string
  shortText: string
  /** 0 ~ 1 */
  progress: number
  /** true = 不确定进度（没有总时长，比如正在洗浴） */
  indeterminate?: boolean
  /** 0xRRGGBB */
  color: number
  /** 场景：class / shower / laundry —— 决定状态栏小图标 */
  icon?: string
  /** epoch ms；到点后系统自动移除这条通知 */
  timeoutAt?: number
}

interface LiveUpdatesNativeModule {
  isSupported(): boolean
  getStatus(): NativeLiveStatus
  post(payload: NativeLivePayload): Promise<boolean>
  cancel(id: number): Promise<void>
  cancelAll(): Promise<void>
  /** 跳系统里本应用的「实时动态 / 流体云」开关页；跳不过去会依次退到通知设置、应用详情 */
  openPromotionSettings(): Promise<boolean>
  /** 后台闹钟：json = ClassAlarmEvent[]，返回排上的数量 */
  scheduleAlarms(json: string): Promise<number>
  /** 是否有「闹钟和提醒」精确闹钟权限（Android 12+） */
  canScheduleExactAlarms(): boolean
  /** 跳系统「闹钟和提醒」授权页 */
  openExactAlarmSettings(): Promise<boolean>
  /** 洗浴期间的前台服务（常驻通知「正在用水」） */
  startHotWaterService(json: string): Promise<boolean>
  stopHotWaterService(): Promise<void>
  /** 测试：seconds 秒后弹一条提醒；2 = 精确闹钟已排上（准时），1 = 只能排不精确的（会被拖到 1~2 分钟后），0 = 失败 */
  scheduleTestAlarm(seconds: number): Promise<number>
}

let cached: LiveUpdatesNativeModule | null | undefined

/** 原生模块不可用时（例如 Web / 未重新构建的旧包）返回 null，调用方自行降级 */
export function getLiveUpdatesNative(): LiveUpdatesNativeModule | null {
  if (cached !== undefined) return cached
  try {
    cached = requireOptionalNativeModule<LiveUpdatesNativeModule>('LiveUpdates')
  } catch {
    cached = null
  }
  return cached
}