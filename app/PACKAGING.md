# HBuilderX 打包说明（Android）

## 前置

- HBuilderX **5.34**（编译器 5.34 / vue3）：本机路径 `C:\Users\admin\Desktop\HBuilderX-5.34\HBuilderX\HBuilderX.exe`（旧 5.26 保留未删）
- 工程依赖 `@dcloudio/*` 必须与 HBuilderX 同版本：当前 `3.0.0-5030420261029002`（对应 HBuilderX 5.34 正式版）。改依赖后必须 `pnpm install --no-frozen-lockfile`（默认 frozen-lockfile 会直接失败）
- 首次"运行到手机/云打包"会提示下载 App 插件（`uniapp-cli-vite`、`launcher`、`amazon-corretto`、`uts-development-android` 等），需登录 DCloud 账号联网安装；JDK 由 `amazon-corretto` 插件自带
- DCloud 账号（云打包需要）
- Android 签名证书（keystore，自己生成并保管）
- `app/` 已安装依赖（`pnpm install`；本机无 pnpm 时用 `npx --yes pnpm@10.15.0 install`）
- `@dcloudio/uni-uts-v1` 已安装（`build:app` 编译 UTS 插件需要）

## 线上环境（2026-10-20 已部署；2026-12-19 入口更正）

> **2026-12-19 当前准生产入口（实测 HTTPS 200）**：H5 / 管理后台 / API 同源 `https://obopxgormcoo.sealosbja.site`（管理端 `https://obopxgormcoo.sealosbja.site/admin/`），北京 devbox 拓扑（Ingress `devbox-reufebykdrqt` → devbox `:8080` `node deploy/devbox/server-web.mjs` → 后端 `127.0.0.1:3000`；数据面为 `ns-i1sb3p61` 托管 test-db1 / test-db / test-db2）。完整证据与边界见根目录《Sealos部署核对清单.md》§九。

- 2026-10 杭州首署历史地址：`https://fazwhznenrqo.sealoshzh.site`（当前是否仍对外无法从本机终判，见核对清单 §9.5）
- 打 App 基座前，在仓库根目录执行（**当前必须显式传 `-ApiOrigin`**；脚本 `deploy/sealos/prepare-app-build.ps1` 第 15 行无参默认值仍是旧杭州域名，该默认值属代码，本次文档同步未改）：
  ```powershell
  .\deploy\sealos\prepare-app-build.ps1 -ApiOrigin "https://obopxgormcoo.sealosbja.site"
  ```
  注意：若直接无参执行 `.\deploy\sealos\prepare-app-build.ps1`，`VITE_API_ORIGIN` 会取脚本第 15 行的旧杭州默认值 `https://fazwhznenrqo.sealoshzh.site`。脚本会写入 `app/.env.production.local`（API 域名 + 原生通话开关）；打完基座执行
  ```powershell
  .\deploy\sealos\prepare-app-build.ps1 -Restore
  ```
  删除，避免影响 H5 构建。
- 详细部署记录：`deploy/sealos/DEPLOYED-2026-10-20.md`

## 运行 / 调试

1. HBuilderX 打开 `app/` 目录（CLI 工程，真机基座/云打包都从这里跑；`dist/build/app` 仅离线打包时作为资源目录导入）
2. 运行 → 运行到浏览器（H5）或 运行到手机（App）
3. **启用原生通话**：在 `app/.env`（或打包环境）设置 `VITE_USE_NATIVE_CALL=1`，
   然后制作**自定义基座**（UTS/Kotlin 原生插件必须自定义基座，标准基座不含插件）
4. 真机首次运行会请求相机/麦克风权限；通知权限只影响前台服务通知展示，不阻断通话

## 原生插件（kaifa-webrtc）

- 位置：`src/uni_modules/kaifa-webrtc/`
- 依赖：`io.getstream:stream-webrtc-android:1.3.9`（见 `config.json`），minSdk 26
- `build:app` 会生成 `uni_modules/kaifa-webrtc/uts.../src/index.kt`（UTS→Kotlin 代理）
- 已接入：`nativeCallService` 与通话页，复用现有 socket 信令（默认关闭）
- **Kotlin 未在 HBuilderX 编译验证**：PeerConnection.Observer 方法集、stream-webrtc 1.3.9 API、
  SurfaceView 与 WebView 层级可能需要真机阶段修正

## 云打包

1. `src/manifest.json` 里确认 `appid`（当前占位 `__UNI__KAIFA01`，需换成真实 AppID）
2. `manifest.json` 的 `app-plus.distribute.android` 已列权限：相机、麦克风、前台服务、通知、网络等
3. 发行 → 原生App-云打包；选择 Android、签名证书、包名（当前未最终确定）
4. 打包含原生插件的正式包前，先用自定义基座跑通真机通话/上传/socket

## 当前限制

- 后端未部署时接口全部失败，页面只能看布局
- App 上传已实现（头像/动态图/视频/收款码/证件照），仍需真机验证临时路径与 `uni.uploadFile`
- App 语音介绍已接原生录音（`src/services/audioRecorder.js`，单例 + `uni.getRecorderManager`），仍需真机验证权限与产物
- App 分享走 `plus.share.sendWithSystem` 系统分享面板，失败回落复制链接（`SharePopup.vue`）
- 权限被拒引导弹层在 App 端可一键跳系统权限页（`uni.openAppAuthorizeSetting`）
- P2P 取数在 App 端回退签名 URL
- 原生通话默认关闭；开启后 H5 不受影响
- iOS 已补 5 项隐私权限文案（`manifest.json` → `app-plus.distribute.ios.privacyDescription`），但**未做 iOS 真机/云打包验证**
- App 内 `VITE_API_ORIGIN` 必须填线上 HTTPS 域名，否则 `uni.request` 走相对路径会失败
- App 端已对后端返回的相对媒体路径（`/uploads/...`）统一补全为绝对地址（`src/utils/mediaUrl.js`，在请求层、上传返回、socket 消息三处生效），前提是配了 `VITE_API_ORIGIN`
- `manifest.json` 已关闭 uni 统计（`uniStatistics.enable=false`），构建产物 `app-service.js` 由 1619KB 降到 1551KB

## 打包前检查

```bash
cd app
npx --yes pnpm@10.15.0 task:auto
```

要求 `doctor/install/test/build-h5/smoke-h5/build-app/report` 全绿；`build-app` 产物在 `dist/build/app`。
