import type { WeekRule } from '../types'

/**
 * 解析教务课表的周次描述（zcd）。
 *
 * 常见写法：「1-16周」「1-16周(单)」「2-16周(双)」「1-8周,10-16周」「5周」「第1-16周」。
 * 兼容的变体：
 * - 单双周按「每一段」单独判断（如「1-8周(单),9-16周(双)」两段各自保留），
 *   以前是整串一起判断，把这样的课全标成单周或双周，另一半周次的课就丢了。
 * - 分隔符支持逗号 / 顿号 / 分号 / 斜杠 / 空白；区间符支持 - ~ ～ — – － 至 到。
 * - 括号里其他文字（如「(实验)」「(1-16周)」）忽略，但仍保留其中的 单 / 双。
 */
export function parseWeekRules(zcd: string): WeekRule[] {
  const normalized = String(zcd ?? '')
    .replace(/[（(]/g, '(')
    .replace(/[）)]/g, ')')
    .replace(/[~～〜—–－至到]/g, '-')
    .replace(/[第周]/g, '')
    // 「1-16 (单)」这种括号前有空格的先拼回去，避免按空白切段时把单双周丢了
    .replace(/\s*\(/g, '(')
  const parts = normalized.split(/[,，、;；/\s]+/).filter(Boolean)
  const rules: WeekRule[] = []

  for (const part of parts) {
    // 「单双」「双单」表示每周都有
    const parity: WeekRule['parity'] = /单双|双单/.test(part)
      ? undefined
      : /单/.test(part)
        ? 'odd'
        : /双/.test(part)
          ? 'even'
          : undefined
    const body = part.replace(/\([^)]*\)/g, '')
    const range = body.match(/(\d+)\s*-\s*(\d+)/)
    if (range) {
      const from = Number(range[1])
      const to = Number(range[2])
      if (from > 0 && to >= from && to <= 30) rules.push({ from, to, parity })
      continue
    }
    const single = body.match(/\d+/)
    if (single) {
      const week = Number(single[0])
      if (week > 0 && week <= 30) rules.push({ from: week, to: week, parity })
    }
  }

  // 完全解析不出来时按 1-20 周处理（以前只兜底到 16 周，17 周以后的课会凭空消失）
  return rules.length ? rules : [{ from: 1, to: 20 }]
}
