/**
 * 把系统/网络抛出的英文错误转成用户能看懂的中文，
 * 并在可能的情况下给出下一步操作。
 */
export function friendlyError(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : ''
  const text = raw.trim()
  if (!text) return fallback
  if (/Network request failed|Failed to fetch|fetch failed|Unable to resolve host|ECONN|ENOTFOUND|ENETUNREACH|network is unreachable/i.test(text)) {
    return '网络连接失败。请检查 Wi-Fi 或移动数据后重试。'
  }
  // 已经明确说明「结果未确认」的错误原样保留语义（如开关水超时，设备可能已动作）
  if (/结果未确认|结果可能尚未确认|未确认设备已关闭/.test(text)) return text
  if (/AbortError|aborted|timeout|timed out|超时/i.test(text)) {
    return '请求超时。请检查网络后重试。'
  }
  if (/Location services are disabled|location services.*disabled|定位服务未开启/i.test(text)) {
    return '系统定位服务未开启。请打开系统定位，或手动搜索区县。'
  }
  if (/permission.*denied|denied.*permission|权限被拒绝/i.test(text)) {
    return '定位权限被拒绝。请在系统设置中允许湖工通使用定位，或手动搜索区县。'
  }
  if (/Unable to download|download.*fail|下载失败/i.test(text)) {
    return '更新下载失败。请检查网络后重试。'
  }
  if (/No Activity found|ActivityNotFound/i.test(text)) {
    return '无法打开系统安装界面。请允许湖工通安装未知应用后重试。'
  }
  if (/INSTALL_FAILED|install.*fail|安装失败/i.test(text)) {
    return '安装失败。请确认已允许湖工通安装未知应用，并重新下载。'
  }
  if (/安装包校验|SHA-?256|integrity|hash\s*(mismatch|不一致)|校验失败/i.test(text)) {
    return '安装包校验失败。请重新下载更新。'
  }
  if (/SSL|certificate|handshake|证书/i.test(text)) {
    return '安全连接失败。请检查网络或稍后重试。'
  }
  if (/Invalid Host|Invalid.*key|Unauthorized|Forbidden|HTTP\s*40[13]|\b40[13]\b|鉴权/i.test(text)) {
    return '登录状态可能已失效或没有权限，请重新登录后再试。'
  }
  if (/429|too many requests|频繁/i.test(text)) {
    return '请求过于频繁。请稍等几分钟再刷新。'
  }
  if (/HTTP\s*5\d\d|服务暂时不可用|服务不可用/i.test(text)) {
    return '服务暂时不可用。请稍后重试。'
  }
  if (/[\u4e00-\u9fa5]/.test(text)) return text
  return fallback
}

export function withSolution(message: string, solution: string): string {
  if (/请|重试|检查|打开|允许/.test(message)) return message
  return `${message}。${solution}`
}