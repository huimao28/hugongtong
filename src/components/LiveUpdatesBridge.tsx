import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import {
  buildAlarmEvents,
  buildClassTask,
  buildHotWaterTask,
  buildLaundryTask,
  cancelAllLive,
  getLiveSettings,
  loadLiveSettings,
  refreshLivePreviews,
  startHotWaterService,
  stopHotWaterService,
  subscribeLiveSettings,
  syncAlarms,
  syncLiveUpdates,
  type LiveTask,
} from '../services/liveUpdates'
import { useApp } from '../state/AppProvider'
import { useLaundry } from '../state/LaundryProvider'
import { useTheme } from '../state/ThemeProvider'
import { useUtility } from '../state/UtilityProvider'

/** 每 15 秒重算一次「上课（含课前 30 分钟）/ 正在洗浴 / 洗衣」并推给原生通知 */
const TICK_MS = 15000

/**
 * 实时动态桥接：不渲染任何东西，只负责把当前状态算成通知内容。
 * 放在根布局里，保证任何页面（或切到后台）都持续更新。
 */
export function LiveUpdatesBridge() {
  const { courses, schedule, semesterStart } = useApp()
  const { ujingOrder } = useLaundry()
  const { life798Active, life798Wallet, life798Devices, active, devices } = useUtility()
  const { colors } = useTheme()
  const hotServiceOn = useRef(false)

  useEffect(() => {
    void loadLiveSettings()
  }, [])

  useEffect(() => {
    let cancelled = false

    const run = () => {
      if (cancelled) return
      const now = new Date()
      const settings = getLiveSettings()
      const tasks: LiveTask[] = []

      if (!settings.enabled) {
        // 总开关关掉：把所有还挂着的东西一次清干净（含「试一下」的预览）
        void cancelAllLive()
        if (hotServiceOn.current) {
          hotServiceOn.current = false
          void stopHotWaterService()
        }
      } else {
        if (settings.class) {
          const task = buildClassTask(now, courses, schedule, semesterStart)
          if (task) tasks.push(task)
        }
        if (settings.shower) {
          // 慧生活 798 能洗浴的设备
          if (life798Active && life798Active.kind === 'bath') {
            const device = life798Devices.find((item) => item.id === life798Active.deviceId)
            const task = buildHotWaterTask(
              now.getTime(),
              {
                deviceId: life798Active.deviceId,
                startedAt: life798Active.startedAt,
                deviceName: device?.name,
              },
              life798Wallet?.balance ?? null,
            )
            if (task) tasks.push(task)
          }
          // 趣智热水（宿舍热水表）正在出水：在「服务 → 宿舍用水」点了开始就有 active.shower
          const bath = active.shower
          if (bath) {
            const device = devices.shower
            const deviceName = device ? device.customName || device.room || device.name : undefined
            const task = buildHotWaterTask(
              now.getTime(),
              { deviceId: bath.snCode, startedAt: bath.startedAt, deviceName },
              null,
            )
            if (task) tasks.push(task)
          }
        }
        if (settings.laundry) {
          const task = buildLaundryTask(now, ujingOrder)
          if (task) tasks.push(task)
        }
        void syncLiveUpdates(tasks, colors.indigo)
        void refreshLivePreviews(colors.indigo)

        // 洗浴期间挂前台服务保活：「正在用水」那张卡就是它的常驻通知
        const hotTask = tasks.find((task) => task.kind === 'shower')
        if (hotTask) {
          if (!hotServiceOn.current) {
            hotServiceOn.current = true
            void startHotWaterService(hotTask, colors.indigo)
          }
        } else if (hotServiceOn.current) {
          hotServiceOn.current = false
          void stopHotWaterService()
        }
      }

      // 后台闹钟：上课 3 个点（课前 30 分钟 / 上课 / 下课）+ 洗衣到点「洗完了」
      void syncAlarms(
        buildAlarmEvents(
          now,
          courses,
          schedule,
          semesterStart,
          colors.indigo,
          settings.enabled && settings.class,
          settings.enabled && settings.laundry,
          ujingOrder,
        ),
      )
    }

    run()
    const timer = setInterval(run, TICK_MS)
    const unsubscribe = subscribeLiveSettings(run)
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') run()
    })

    return () => {
      cancelled = true
      clearInterval(timer)
      unsubscribe()
      appStateSub.remove()
    }
  }, [
    colors.indigo,
    courses,
    schedule,
    semesterStart,
    ujingOrder,
    life798Active,
    life798Wallet,
    life798Devices,
    active,
    devices,
  ])

  return null
}