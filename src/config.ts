/** 应用名称与标语 */
export const APP_NAME = '湖工通'
export const APP_TAGLINE = '课表 · 水电 · 生活 · 服务大厅'

/** 开源项目主页 */
export const PROJECT_URL = 'https://github.com/Hiroshi2233/hugongtong'

/**
 * 云端 AI 内容与天气缓存服务（自建服务端，源码见仓库外 ai-feed-server）。
 * 形如 https://your-server.example.com:端口 ；留空时 App 完全退回本地直连逻辑（Open-Meteo / 一言）。
 */
export const AI_BASE_URL = (process.env.EXPO_PUBLIC_AI_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '')

/**
 * 社慧通登录通道（可选）：微信小程序 AppID 与版本号，通过环境变量注入，不提交到仓库。
 * 留空时请求不带 Referer，部分登录通道可能不可用。
 */
export const SHEHUITONG_WX_APPID = (process.env.EXPO_PUBLIC_SHEHUITONG_WX_APPID ?? '').trim()
export const SHEHUITONG_WX_VERSION = (process.env.EXPO_PUBLIC_SHEHUITONG_WX_VERSION ?? '111').trim()

/** GitHub 加速镜像（按实测速度排序，第三方公益节点，失败会自动切换下一个） */
export const GITHUB_MIRROR_PREFIXES = [
  'https://xsadwsd.kdns.fr/',
  'https://tvv.tw/',
  'https://fastgit.cc/',
  'https://github.ednovas.xyz/',
  'https://gh-proxy.org/',
  'https://ghproxy.net/',
  'https://gh-proxy.com/',
]
