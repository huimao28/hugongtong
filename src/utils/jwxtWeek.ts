/**
 * 从教务「学生课表查询」页面 HTML 里提取"当前是第几周"。
 *
 * 正方教务打开课表页时会默认停在本周，页面里通常能从这几处看出来：
 * - 隐藏字段 / 输入框：id 或 name 为 dqzc / zc；
 * - 周次下拉框里带 selected 的选项（文字形如「第 12 周」）；
 * - 高亮的周次按钮（class 带 active / current / selected 等，文字形如「第12周」）；
 * - 内联脚本里的 dqzc 变量或 ?zc=12 之类的参数。
 *
 * 都找不到就返回 null（调用方不要动开学日期）。
 * 页面脚本里（jwxtScripts.ts 的 buildTimetableScript）有一份同逻辑的 DOM 版，
 * 那边能直接看渲染后的 DOM / iframe，这里只给直连教务的路径用。
 */
export function extractCurrentWeekFromHtml(html: string): number | null {
  if (!html) return null
  const text = String(html)
  const valid = (raw: unknown): number | null => {
    const n = Number(raw)
    return Number.isFinite(n) && n >= 1 && n <= 30 ? Math.trunc(n) : null
  }

  // 1) 输入框：id / name 为 dqzc 或 zc，value 是周次（value 与属性顺序不固定，两边都试）
  const fieldPatterns = [
    /<(?:input|textarea)[^>]*(?:id|name)=["']?dqzc["']?[^>]*value=["']?(\d{1,2})\b/i,
    /<input[^>]*value=["']?(\d{1,2})\b[^>]*(?:id|name)=["']?dqzc["']?/i,
    /<(?:input|textarea)[^>]*(?:id|name)=["']?zc["']?[^>]*value=["']?(\d{1,2})\b/i,
    /<input[^>]*value=["']?(\d{1,2})\b[^>]*(?:id|name)=["']?zc["']?/i,
  ]
  for (const pattern of fieldPatterns) {
    const match = text.match(pattern)
    const week = match ? valid(match[1]) : null
    if (week) return week
  }

  // 2) 周次下拉框里 selected 的选项
  const selectRe =
    /<select[^>]*(?:id|name)=["']?[^"'\s>]*zc[^"'\s>]*["']?[^>]*>([\s\S]*?)<\/select>/gi
  let sm: RegExpExecArray | null
  while ((sm = selectRe.exec(text))) {
    const option = sm[1].match(/<option[^>]*selected[^>]*>([\s\S]*?)<\/option>/i)
    if (!option) continue
    const num = option[0].match(/(\d{1,2})/) ?? option[1].match(/(\d{1,2})/)
    const week = num ? valid(num[1]) : null
    if (week) return week
  }

  // 3) 内联脚本 / URL 参数里的 dqzc、zc、当前周字样
  const scriptPatterns = [
    /dqzc\s*[:=]\s*["']?(\d{1,2})\b/i,
    /["']dqzc["']\s*[:=]\s*["']?(\d{1,2})\b/i,
    /[?&]zc=(\d{1,2})\b/i,
    /(?:当前周|本周)[^0-9]{0,8}(\d{1,2})\s*周?/,
  ]
  for (const pattern of scriptPatterns) {
    const match = text.match(pattern)
    const week = match ? valid(match[1]) : null
    if (week) return week
  }

  // 4) 高亮的周次按钮 / 单元格
  const activeRe =
    /<[a-z]+[^>]*class=["'][^"']*(?:active|curr|current|selected)[^"']*["'][^>]*>\s*第?\s*(\d{1,2})\s*周\s*</gi
  let am: RegExpExecArray | null
  while ((am = activeRe.exec(text))) {
    const week = valid(am[1])
    if (week) return week
  }

  return null
}
