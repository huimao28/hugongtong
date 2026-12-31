/** 宿舍淋浴供水时段（分钟为当日 0 点起的分钟数） */
export interface SupplySlot {
  label: string
  time: string
  start: number
  end: number
}

export const SUPPLY_SLOTS: SupplySlot[] = [
  { label: '早', time: '6:30–9:30', start: 6 * 60 + 30, end: 9 * 60 + 30 },
  { label: '午', time: '11:30–13:30', start: 11 * 60 + 30, end: 13 * 60 + 30 },
  { label: '晚', time: '17:00–23:00', start: 17 * 60, end: 23 * 60 },
]

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

export function isSupplyNow(slot: SupplySlot, now: Date = new Date()): boolean {
  const minutes = minutesOfDay(now)
  return minutes >= slot.start && minutes <= slot.end
}

/** 当前所在的供水时段（不在任何时段内时返回 null） */
export function findActiveSupplySlot(now: Date = new Date()): SupplySlot | null {
  return SUPPLY_SLOTS.find((slot) => isSupplyNow(slot, now)) ?? null
}

/** 当天该时段的起止时间 */
export function supplySlotRange(slot: SupplySlot, now: Date = new Date()): { start: Date; end: Date } {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const start = new Date(day.getTime() + slot.start * 60000)
  const end = new Date(day.getTime() + slot.end * 60000)
  return { start, end }
}

/** 下一个尚未结束的供水时段（含起始时间，最多向后找 7 天） */
export function findNextSupplySlot(
  now: Date = new Date(),
): { slot: SupplySlot; start: Date; end: Date } | null {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(base.getTime() + offset * 86400000)
    for (const slot of SUPPLY_SLOTS) {
      const start = new Date(day.getTime() + slot.start * 60000)
      const end = new Date(day.getTime() + slot.end * 60000)
      if (end.getTime() > now.getTime()) {
        return { slot, start, end }
      }
    }
  }
  return null
}