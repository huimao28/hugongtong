import { router } from 'expo-router'
import { buildHbeuAppUrl, HBEU_APPS_FALLBACK, toHbeuServiceApps } from './apps'
import { ONECARD_SSO_URL } from './hbeu'

/**
 * 打开一卡通充值（学校官方「卡片充值」手机页）。
 * 已有一卡通令牌直接打开；没有令牌先走一卡通统一身份认证 WebView，拿到令牌后由 WebView 自动跳转。
 */
export function openOneCardRecharge(
  hbeu: { access_token?: string } | null | undefined,
  title = '一卡通充值',
) {
  const apps = toHbeuServiceApps(HBEU_APPS_FALLBACK)
  const app =
    apps.find((item) => item.id === 'hbeu:card-recharge') ??
    apps.find((item) => item.id.includes('recharge') || item.name.includes('充值'))
  if (!app) return
  if (!hbeu?.access_token) {
    router.push({
      pathname: '/webview',
      params: {
        url: ONECARD_SSO_URL,
        title,
        closeOnToken: '1',
        afterTokenUrl: buildHbeuAppUrl(app, '__HGT_TOKEN__'),
        afterTokenTitle: title,
      },
    })
    return
  }
  const url = buildHbeuAppUrl(app, hbeu.access_token)
  if (!url) return
  router.push({ pathname: '/webview', params: { url, title } })
}
