# 湖工通（Hugongtong）

面向湖北工程学院校园生活的非官方个人工具应用：今日课表、水电、洗衣、电动车充电、服务大厅、图书馆与纸本外观，集中在一个 App 里。

> **非官方声明**：本项目为个人开发的学习/自用工具，与学校及其下属部门、图书馆、各后勤服务商等第三方均无隶属、合作或授权关系。相关服务的使用须遵守其自身规则与学校管理规定；作者不对第三方服务的可用性、数据准确性或交易结果承担责任。详见 App 内《用户协议》《隐私政策》《风险告知与免责声明》。

当前版本：**1.1.2**（versionCode 60）· 更新日志见 [CHANGELOG.md](./CHANGELOG.md)

## 功能

- **今日**：当天课程与本周课表、3 天天气、生活状态（热水 / 电量 / 充电 / 洗衣）与快捷操作；顶部公告横幅支持自定义字色与跑马灯滚动，可一键关闭。
- **课表**：登录学校办事大厅（统一身份认证）后自动同步课表，也支持手动导入；学期与周次、宫格视图、课程详情（当天的课显示逐小时天气）。
- **水电**：宿舍热水、直饮水、电费查询与开阀（需本人对应服务账号登录，写操作遵循其计费规则）；**支持多块电表**（空调 / 照明分表宿舍可同屏切换），并与校园卡余额联动显示。
- **洗衣**：两套洗衣服务可在页面切换，扫码或从已绑定设备读取档位、下单、支付与启停。
- **电动车充电**：绑定设备、余额与近一年消费、扫码选端口与套餐、充电记录与功率曲线。
- **服务大厅**：教务考试 / 成绩移动端查询、校园卡、请假与节假日离返校、第二课堂、校园 AI 对话等校内入口；**常用入口长按可自定义排序**。
- **图书馆**：统一身份认证登录后使用我的借阅、我的推荐、电子证、图书检索、电子资源等应用；存包柜预约需按图书馆自身规则在馆方渠道内完成。
- **外观与主题**：4 套纸本配色（湖工纸本 / 海盐蓝绿 · 浅色，夜读纸本 / 墨玉流光 · 深色），支持浅色 / 深色 / 跟随系统，玻璃质感、圆角、动效可调；底栏为可透出下方内容的液态玻璃。
- **更新**：正式版读取仓库静态版本清单 `announcements/update.json`（取不到时退回 GitHub Release），测试版读清单的 `test` 字段或 GitHub 预发布。

## 设计说明

- **纸本设计语言**：统一的纸色底、宋体标题、墨色正文与「湖工」水印，所有卡片、分段控件、弹层、底部导航共用同一套玻璃 / 圆角 / 动效令牌。
- **字体**：全部使用系统默认无衬线字体，不内嵌字体文件（早期版本的思源宋体子集已移除，安装包减约 9 MB）。
- **液态玻璃**：底部导航、分段控件与弹层使用真实模糊（expo-blur + BlurTargetView），每个 Tab 页面各自提供 BlurTarget，底栏按当前 Tab 取对应目标，就能透过底栏看到被模糊的页面内容。

## 隐私与安全

- 仓库与安装包**不内置任何个人账号、密码、令牌、学号、房间或设备信息**。
- 各功能按需登录，登录态、课表数据仅保存在本机（AsyncStorage / SecureStore / 系统 WebView Cookie）。
- 需要登录的页面（统一认证、教务、图书馆等）均在官方 WebView 页面中由用户本人完成登录，App 不收集或上传账号密码。
- `capture/`、`credentials/`、`builds/`、`.env.local` 等敏感目录/文件已在 `.gitignore` 中排除，请勿提交到公开仓库。

## 技术栈

- Expo SDK 58 / React Native 0.88 / TypeScript（strict）
- expo-router 文件路由
- react-native-webview（统一认证、教务、图书馆、支付页）
- expo-blur（玻璃材质）、react-native-reanimated（动效）
- 状态与本机存储：AsyncStorage、expo-secure-store

## 本地运行

环境：Node.js 20+、JDK 17、Android SDK（platform / build-tools 36+）。

```bash
npm install          # postinstall 会执行 scripts/patch-webview-dialogs.mjs
npx expo start       # 开发
npx expo prebuild -p android   # 生成 android/ 工程
npx expo run:android # 本地构建 Android（需已配置 Android SDK / 模拟器或真机）
npm run lint         # ESLint
npx tsc --noEmit     # 类型检查
```

> `android/` 目录由 prebuild 生成、默认不入库；修改 `app.json` 或插件后重新 prebuild 即可。

### 环境变量

复制 `.env.example` 为 `.env.local`（已被忽略）后填写：

```bash
EXPO_PUBLIC_AI_BASE_URL=https://your-server.example.com:端口   # 可选：小湖 AI 与天气缓存服务
```

配置后：今日页「小湖」优先向服务端请求按场景生成的个性化话语（结合课表、天气、时间、水电余额，失败自动回退预生成寄语 / 一言 / 今日诗词）；天气改用服务端缓存的和风数据（全用户共用一份，15 分钟刷新），服务端不可达时回退到 Open-Meteo。留空则完全使用本地直连逻辑，行为与旧版一致。和风天气与 AI 密钥只放在服务端（见仓库外的 `ai-feed-server`），不打进安装包。**请勿把真实 Key 提交到仓库**。

### 关于天气定位

天气默认固定定位在湖北工程学院主校区（约 `30.935015, 113.911207`），不申请手机定位权限（Android 定位权限仅用于学生请假网页内的地图定位）。天气请求带本地缓存，避免重复消耗接口额度。

### 更新通道

- 正式版：读取仓库里的静态版本清单 `announcements/update.json`（结构：`{ "schema": 1, "stable": { versionCode, versionName, apkUrl, sha256, size, notes, force?, publishedAt, altUrls? }, "test": { … } }`）。客户端并行请求 jsDelivr、GitHub 镜像、raw.githubusercontent.com，均不占用 GitHub API 匿名配额；结果缓存在本机，比本机更旧的响应会被忽略。所有线路都取不到时，退回 GitHub Releases 的 `latest`（tag 形如 `v1.1.1`，正文里写 `versionCode: NN` 与 `SHA-256: …`，附件为 `.apk`）。
- 测试版（版本名带 `-test`）：优先读清单里的 `test` 字段，没有时查 GitHub 预发布（tag 带 `-test`）。
- 发布新版时：先上传 APK 到 GitHub Release，再更新 `announcements/update.json`（`scripts/update-manifest.mjs` 可根据 APK 自动生成条目）。
- Fork 或二次分发时请把 `src/services/update.ts` 的 `GITHUB_REPO` 换成自己的仓库，或移除更新功能。

## 目录结构

```
src/
  app/           # expo-router 页面（今日 / 生活 / 服务 / 我的 等 tabs、webview、登录、外观、公告后台）
  components/    # UI 组件（PaperUI、CapsuleTabBar、TabBlurTarget、TimetableBanner、弹层…）
  services/      # 教务、统一认证、校园卡、充电、洗衣、图书馆、天气、公告与更新等接口封装
  state/         # App / 水电 / 充电 / 洗衣 / 主题 Provider
  utils/         # 文本排版、错误文案、多电表工具 elecMeters 等
  theme.ts       # 纸本主题配色与玻璃 / 圆角 / 动效令牌
  theme/paper.ts # 字体、字号、间距与圆角尺度
  constants/     # 法律文档（用户协议 / 隐私政策 / 免责声明）
plugins/         # Expo 配置插件（CMake 短路径）
scripts/         # 图标、签名、WebView 弹窗补丁等脚本
```

## 贡献者

- **bro_zhu**：在项目测试过程中提供帮助。
- **Nianyu-cloud**：Issue #1 的实测反馈与多电表原型（`src/utils/elecMeters.ts`）。

## 贡献

欢迎提交 Issue 与 Pull Request。提交前请确保：

- 不包含个人登录信息、Cookie、令牌、学号、手机号或抓包文件；
- 不加入绕过计费、篡改数据或未授权的写操作；
- `npx tsc --noEmit` 与 `npm run lint` 通过。

## 许可协议

本项目采用 [MIT License](./LICENSE) 开源，版权归 Hiroshi2233 所有。第三方依赖、接口服务及校园品牌名称归各自权利人所有。