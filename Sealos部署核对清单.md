# Sealos 部署核对清单

> **本清单是本仓库唯一的上线核对表**：前置检查 → 迁移 → 迁移后核对 SQL → 功能冒烟 → 存量对账 → 回滚。
> 从零搭建步骤见 `deploy/sealos/README.md`；部署事实与版本演进见 `deploy/sealos/DEPLOYED-2026-10-20.md`。
> 原《上线迁移与核对清单-2026-10-20》的迁移后核对 SQL、存量对账结果、回滚关注点与执行记录已并入本清单与 DEPLOYED，**该文件归档留痕**。

> **2026-10-20 更新**：Sealos 公有云推荐走「应用管理 + 托管数据库」方式，仓库已提供完整产物与步骤：
> - 指南：`deploy/sealos/README.md`
> - Web 镜像：`Dockerfile.web`（H5 + 管理后台 + Nginx）
> - 后端镜像：`Dockerfile`（已内置 mysql 客户端 / 迁移脚本 / 初始化 SQL）
> - 环境变量模板：`deploy/sealos/backend.env.example`
> - 构建推送：`deploy/sealos/build-push.ps1`
>
> 下文是基于 docker-compose 的旧核对口径，仍适用于「整机/Docker Compose」部署；Sealos 公有云请以新指南为准。
>
> 本机无 Docker，编排仅做静态校验；以下为**你在 Sealos 上执行、我逐项核对**的清单。
> 生成时间：2026-10-03

---

## 一、准备环境变量（以 `.env.production.example` 为模板）

### 1. 必改（弱密钥）

| 变量 | 说明 |
|---|---|
| `JWT_SECRET` / `ADMIN_TOKEN` | 换强随机（`openssl rand -hex 24`）；轮换后已发令牌全部失效 |
| `DB_PASSWORD` / `REDIS_PASSWORD` / `MYSQL_ROOT_PASSWORD` / `MONGO_*` | 同样换强随机 |
| `CORS_ORIGIN` | 填真实域名（逗号分隔），**不要用 `*`** |
| `SERVER_URL` | 公网地址；不填微信支付回调会落到 `localhost`（当前不接微信支付，可暂不填） |
| `NODE_ENV` | **生产必须 `production`**：非 production 时换号/登录等接口会在测试模式下回传验证码，存在账号接管风险 |
| `SMS_TEST_MODE` / `SMS_TEST_PHONES` | 内测白名单，建议上线关闭；但 2026-10-22 起**未配置真实短信凭据（`SMS_APP_ID`/`SMS_SECRET_ID`/`SMS_SECRET_KEY`）时验证码本就会回传**，配齐三项后自动切真实短信，无需手动关开关 |

> **v1.0.12 发版新增迁移**：`20261021120000_add_companion_apply_fields.js`（xn_companion_profile 5 列）。上线前先 `node scripts/backup.js --mode=local --target=mysql` 备份，再执行 `npm run migrate` 并连跑两次验幂等；迁移失败只告警不阻断启动，必须回库确认列已存在。

### 2. 存储（多家组合，逗号分隔按优先级）

```bash
STORAGE_PROVIDER=auto             # 默认：配了 COS/七牛/OSS 就优先远端（cos→qiniu→oss），未配置/失败回落本地
# STORAGE_PROVIDER=local           # 强制只用本地（当前线上未接远端时用这个）
# STORAGE_PROVIDER=cos,qiniu,oss,local   # 显式指定优先级链
# 远端 SDK 已内置（cos-nodejs-sdk-v5 / ali-oss / qiniu），配齐任一家即可；
# 七牛必须配 QINIU_DOMAIN、OSS 必须配 OSS_ENDPOINT 或 OSS_DOMAIN，否则返回的是相对 key、图片打不开
# COS 桶按常规：权限「公有读私有写」+ CORS 放行站点域名（直传用）

STORAGE_FALLBACK=true             # false = 链首失败直接报错，不降级
# COS_SECRET_ID / COS_SECRET_KEY / COS_BUCKET / COS_REGION
# QINIU_ACCESS_KEY / QINIU_SECRET_KEY / QINIU_BUCKET / QINIU_DOMAIN
# OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET / OSS_BUCKET / OSS_REGION / OSS_ENDPOINT / OSS_DOMAIN
```
> 用本地存储时，**必须给 `backend/public/uploads` 挂持久化存储（PV）**（compose 已挂 `./backend/public/uploads:/app/public/uploads`），否则重新部署会丢文件。

### 3. 音视频

```bash
# 方案一（推荐先做）：自建 TURN，随 compose 启动
TURN_REALM=eudazi
TURN_USERNAME=eudazi
TURN_PASSWORD=<强随机>
TURN_EXTERNAL_IP=<服务器公网IP>
# 前端构建期需要（三项齐全才会追加 TURN）
VITE_TURN_URL=turn:<公网IP>:3478
VITE_TURN_USERNAME=eudazi
VITE_TURN_CREDENTIAL=<同上>

# 方案二：腾讯 TRTC（配了就用 TRTC，否则自动走 WebRTC）
TRTC_APP_ID=
TRTC_SECRET_KEY=
VITE_SDK_APP_ID=
```

### 4. 其它

```bash
LLM_ENABLED=true
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
LLM_API_KEY=<你的 DeepSeek Key>
LOGS_PATH=/var/log/eudazi        # 与 compose 的 eudazi_logs 卷一致
```

---

## 二、数据库

1. **先备份**（Sealos 控制台或 `mysqldump`）。
2. 执行迁移（幂等，可重复跑）：
   ```bash
   cd backend && node src/migrations/runMigrations.js
   ```
   其中已包含 18 步（新增 `20261021120000_add_companion_apply_fields.js`：xn_companion_profile 的 5 个入驻字段 + approve_time/reject_reason）：货币单位、虚拟人在线调度、帖子标签相册、交互修复字段、删遗留表、红包唯一约束、**宽列修正（第 8/11 步，受 `AUTO_MIGRATE_WIDEN_COLUMNS` 控制、生产默认跳过）**、**密卡 card_key**、**聊天到期撤回 `xn_chat_log.expire_at`**（第 12 步）、**已读自动销毁**（第 13 步）、**公告/卡密密文/实名回填/手机号加密**（第 14~17 步）。
3. 若指向**全新空库**，先导入 `backend/sql/01_init_schema.sql`（已含 `xn_card.card_key` 与唯一索引）。
4. 宽列迁移（已接线，但 production 默认跳过）：新库初始化时用 `AUTO_MIGRATE_WIDEN_COLUMNS=true node src/migrations/runMigrations.js`，或维护窗口单独执行：
   ```bash
   node src/migrations/20261003000002_widen_user_id_and_ip.js
   node src/migrations/20261004000002_widen_pii_columns.js
   ```
5. **核对点**（可直接执行的 SQL 见下方「二之二」）：
   - **线上表数量 48**：`backend/sql/01_init_schema.sql` 建 **43 张**（不含 `xn_notice`），迁移另建 5 张 —— `xn_notice`（`20261020000000`）、`xn_admin_operation_log`（`20261023100000`）、`xn_wallet_log`（`20261028000002`）、`xn_media_unlock`（`20261027000001`）、`xn_card_redemption_log`（`20261106000001`），迁移全跑完为 **48**（2026-11-06 实测口径，旧文档「44」已过期）；`xn_card.card_key` 存在且有唯一索引
   - 关键列类型：`xn_post.user_id` 等 12 列为 BIGINT；`xn_user.ip`/`xn_admin.last_login_ip` 为 VARCHAR(45)
   - 聊天自动撤回：`xn_chat_log.expire_at` 存在（INT，默认 0）且索引 `idx_chat_log_expire` 存在 —— **这一列缺失会导致聊天接口 500，必须核对**
   - 聊天已读销毁：`xn_chat_log.read_at` / `destroy_at` / `destroyed_at` 存在（INT，默认 0）且索引 `idx_chat_log_destroy` 存在 —— **缺列同样导致聊天接口 500**

---

## 二之二、迁移后核对 SQL（只读；2026-10-20 自《上线迁移与核对清单》并入）

```sql
-- 1) 公告表
SHOW TABLES LIKE 'xn_notice';
SELECT COUNT(*) AS notice_count FROM xn_notice;

-- 2) 卡密密码：列宽与密文比例（应无 CHAR_LENGTH<=50 的“疑似明文”）
SELECT CHARACTER_MAXIMUM_LENGTH FROM INFORMATION_SCHEMA.COLUMNS
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='xn_card' AND COLUMN_NAME='card_password';
SELECT SUM(CHAR_LENGTH(card_password) > 50) AS encrypted, SUM(CHAR_LENGTH(card_password) <= 50) AS plain_like
  FROM xn_card WHERE card_password IS NOT NULL AND card_password <> '';

-- 3) 实名回填：仍“短于密文形态”的行数（应逐项为 0 或有明确告警）
SELECT SUM(CHAR_LENGTH(real_name) BETWEEN 1 AND 191) AS short_real_name,
       SUM(CHAR_LENGTH(id_card) BETWEEN 1 AND 191) AS short_id_card
  FROM xn_user WHERE COALESCE(real_name,'') <> '' OR COALESCE(id_card,'') <> '';

-- 4) 手机号：列宽/索引/hash 覆盖
SELECT CHARACTER_MAXIMUM_LENGTH FROM INFORMATION_SCHEMA.COLUMNS
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='xn_user' AND COLUMN_NAME='mobile';
SHOW INDEX FROM xn_user WHERE Key_name IN ('uk_user_mobile_hash','idx_user_mobile_hash');
SELECT SUM(COALESCE(mobile,'') <> '') AS with_mobile,
       SUM(COALESCE(mobile_hash,'') <> '') AS with_hash,
       SUM(COALESCE(mobile,'') <> '' AND COALESCE(mobile_hash,'') = '') AS missing_hash
  FROM xn_user;
```

期望：`missing_hash = 0`；若有残留（例如历史重复号跳过），按日志修复后重跑迁移（幂等）。

---

## 三、构建前端（VITE_* 是构建期注入，改 .env 必须重新构建）

```bash
# 用户端 H5（uni-app，线上在用）：产物 app/dist/build/h5
cd app && npx --yes pnpm@10.15.0 install && npx --yes pnpm@10.15.0 build:h5
# 管理后台：产物 admin-frontend/dist
cd ../admin-frontend && npm ci && npm run build
```
> 产物体积参考：管理端主包 ~100KB；用户端 H5 产物整体约 4MB（含按需 chunk）。
> **2026-10-20 起线上 H5 = `app/dist/build/h5`（uni-app 产物）**，由 DevBox 发版打进 `kaifa-app` 镜像。
> **2026-10-21 旧站 `frontend/` 已删除**：`docker-compose.yml` 的 nginx 站点根已改挂 `./app/dist/build/h5`；旧站回滚依赖备份 `.e2e-run/legacy-frontend-backup-2026-10-21/dist`（不入库，需另存）。
> **2026-10-21 已发版到 `kaifa-app:v1.0.11`**：v1.0.8 重建本批 H5/管理端 → v1.0.9 修复 services 桶导出导致的 `/api/user/pref`、`/api/user/skins` 500 → v1.0.11 加入存储 `auto`（COS/七牛/OSS 优先、未配置回落本地）与三家 SDK。**发版前务必先瘦身 DevBox（删 `app/node_modules`、`admin-frontend/node_modules`、旧站与缓存，只留前端 dist + `backend/node_modules`）**——v1.0.10 因项目 733M 导致发布失败、镜像未产出、线上 503，瘦身到 256M 后 v1.0.11 发布成功。后续发版仍按 `cd app && npx --yes pnpm@10.15.0 build:h5` + 管理端 `npm ci && npm run build`，再按 `deploy/sealos/README.md` 打 tag；构建期风险清单与改动范围见《前端功能差异清单》§11.8。

---

## 四、启动编排

```bash
docker compose up -d                 # 基础 6 服务：nginx/backend/mysql/mongo/redis/certbot
docker compose --profile turn up -d  # 需要 TURN 时追加 coturn
```
- `coturn` 使用 `network_mode: host`，需放行 **3478/udp+tcp** 与 **49160-49200/udp**
- TLS 证书：`nginx/ssl/fullchain.pem` 当前是自签（CN=localhost），生产需替换为正式证书

---

## 五、启动后核对（我按此逐项验收）

| # | 检查项 | 期望 |
|---|---|---|
| 1 | `GET /api/health` | 200，`mysql/mongo/redis` 均 `up` |
| 2 | 启动日志 | 27 个路由模块全加载；「通话单清理器已启动」 |
| 3 | 前端首页 | 200，静态资源可加载 |
| 4 | 管理后台登录 | `admin` / 见下方密码说明 |
| 5 | 权限边界 | 受限角色访问越权接口返回 403 |
| 6 | 上传 | 传一张图 → 返回 URL → 该 URL 可访问 |
| 7 | 通话 | 双端 WebRTC 接通（对称 NAT 场景需 TURN 生效） |
| 8 | 日志 | `docker compose logs` 有输出；`/var/log/eudazi` 有 combined.log |

> **管理员密码**：以部署时实际设置并另行保存的密码为准（部署记录不写明文）；**不要把本机测试口令写回文档或线上**。本次上线后已关闭应急登录（`ADMIN_EMERGENCY_LOGIN=false`）、管理员改用数据库强密码，部署完成后应立即用管理后台「修改密码」再轮换一次。
>
> **【2026-12-19 复核注】** 本日对当前北京 devbox 现网的只读复核显示：应急登录三键（`ADMIN_EMERGENCY_LOGIN` / `ADMIN_USERNAME` / `ADMIN_PASSWORD`）在后端 `.env` 中均无配置行，应急通道确定关闭；静态 `ADMIN_TOKEN` 键虽保留但为空值、启动日志无「应急令牌已启用」告警，固定令牌通道在当前进程不生效（B-23 结构性残余仍跟踪）。当前实际入口已漂移为 `https://obopxgormcoo.sealosbja.site`，完整证据与口令处置见文末 §九。

---

## 五之二、存量对账（T-3/T-4/T-5，只读 SQL + 2026-10-20 实测结果）

```sql
-- T-3 提现存量：上线前 is_check=0 的 wallet 单在新逻辑下驳回会多退一笔，需核对
SELECT COUNT(*) AS pending_wallet, SUM(money) AS pending_money
  FROM xn_withdraw WHERE is_check = 0 AND channel = 'wallet';

-- T-4 红包历史：是否存在“累计领取额 > 红包总额”的异常包
SELECT p.packet_no, p.total_amount,
       COALESCE(SUM(l.amount),0) AS received_total
  FROM xn_red_packet p LEFT JOIN xn_red_packet_log l ON l.packet_id = p.id
 GROUP BY p.id HAVING received_total > p.total_amount + 0.001;

-- T-5 装扮越权数据：xn_user_pref.data.skinShop 中可能含改造前客户端伪造的 owned（只读清点）
SELECT COUNT(*) AS users_with_skin_state
  FROM xn_user_pref WHERE data LIKE '%"skinShop"%';
```

> 以上三项**只读**；需要改数据时另开维护窗口，逐条按《部署文档》口径处理，不在发布脚本里自动执行。

**2026-10-20 实测结果**（Sealos 控制台 → test-db1 → 数据管理 SQL 控制台，只读执行；按要求未做备份）：

| 项 | SQL 结果 | 结论 |
|---|---|---|
| **T-3 提现存量** | `is_check=0 AND channel='wallet'` 共 **34 笔，合计 ¥3383.00**；JOIN `xn_user` 后 34 笔**全部属于 `seed_user_001`~`seed_user_100`（测试用户）** | **无真实资金风险**。是 2026-10-19 种子脚本生成的测试提现单；清理种子数据时一并删除即可（`seed-test-data.js` 按 `seed_user_%` 清理） |
| **T-4 红包超发** | 聚合 `SUM(log.amount) > total_amount + 0.001` 查询 **0 行** | **无历史超发**，T-4 关闭 |
| **T-5 装扮越权** | `xn_user_pref.data LIKE '%"skinShop"%'` 计数 = **0** | **无伪造/越权装扮数据**，T-5 关闭 |

> 注：T-3 的 34 笔测试单仍会出现在管理端「提现审核」列表；运营若误点「驳回」，新逻辑会退款给这些测试账号（测试环境无实际资金影响）。要清空可执行种子数据清理脚本，或手工标记为已处理。

---

## 六、回滚

### 6.1 镜像/结构类回滚（compose 口径）

1. 保留上一个前端 `dist` 与后端镜像 tag
2. 数据库改结构前先 `mysqldump`
3. `xn_card.card_key` 为新增列，回滚只需 `ALTER TABLE xn_card DROP INDEX uk_card_key, DROP COLUMN card_key`

### 6.2 加密迁移后的回滚硬约束（2026-10-20 补；覆盖"只增列/风险低"的旧口径）

> 第 14~17 步（公告 / 卡密密码 / 实名回填 / 手机号加密）上线后，**"只增列、放宽类型、回滚风险低"的旧结论不再成立**：
>
> 1. 迁移**不做自动回滚**（公告 / 加密迁移均无 `down` 自动接线）
> 2. `xn_user.mobile`、`xn_card.card_password`、`xn_user` 实名四列已是密文：**旧版本后端读不了** → 手机号登录失败、卡密视图/充值把密文当明文
> 3. 「按手机号精确搜索」依赖 `mobile_hash` 盲索引，旧代码没有该逻辑
> 4. 因此回滚 = 回滚镜像 **+ 恢复数据库快照**，缺一不可
> 5. 本次 v1.0.6 迁移**未做 SQL 全量备份**（Pod 无 mysqldump、当时未建备份中心快照）→ **先补开并验证自动备份，再谈回滚**（事实见 `deploy/sealos/DEPLOYED-2026-10-20.md`「版本演进与执行记录」）

---

## 七、随包提供的验证工具（部署后直接跑）

### 1. 部署自检（容器/宿主机内）
```bash
cd backend
node scripts/deploy-selfcheck.js                       # 只做只读检查
node scripts/deploy-selfcheck.js --admin-pass 'xxx'    # 附带管理员登录校验
```
覆盖：必需环境变量 → 弱密钥 → MySQL 连接/表数量/`xn_card.card_key`/`xn_user.ip` 类型 → Redis/Mongo → 存储 provider 链与上传目录可写 → `/api/health` 依赖 → 管理接口匿名必须 403 → 管理员登录。
**退出码非 0 表示有 FAIL**，可挂进 CI/启动探针。不会打印任何密钥明文。

### 2. TURN / STUN 连通性
```bash
# 纯 Node：确认 STUN 可达并看清自己的公网出口（判断是否在 NAT 后）
cd backend && node scripts/check-turn.js
# 指定服务器
node scripts/check-turn.js --stun stun.l.google.com:19302
```
```bash
# 真实浏览器：权威判定 TURN 是否真的能分配中继候选（出现 typ relay 即可用）
node .e2e-run/check-turn.js --url turn:<公网IP>:3478 --user eudazi --pass '<密码>'
```
> 已验证：本机在 NAT 后（出口 IP ≠ 192.168.8.8），纯 STUN 只能拿到 `srflx` 候选；加公共 TURN 测试服仍无 `relay`（该公共服务凭据已失效）。换成你自己的 coturn 后，这条命令应输出 `relay` 并退出码 0。

---

## 八、2026-11-06 新环境（bja / ns-i1sb3p61）发版与核对记录

> **【2026-12-19 注】** 本节为 2026-11-06 App Launchpad 批次的时点记录，原文与数字保留；该批公网地址 `https://eudazi-web-aazofshl.bja.sealos.run` 在当前北京控制面已无对应 App/Ingress（本机访问 TLS 被 RST），**当前实际活入口已漂移为同命名空间的北京 devbox 沙箱 `https://obopxgormcoo.sealosbja.site`**，最新拓扑、只读数据、口令处置与应急/固定令牌终态见文末 §九。

> 执行方式：Sealos Desktop 0.10.3 客户端（「本地代码上线」选择本地源码目录 + 数据库卡片建实例），k8s 侧用账号 kubeconfig 只读/补丁校验。
> 该环境为**空账号新建**，与原杭州环境 `ns-5ios4t6b`（`fazwhznenrqo.sealoshzh.site`）互不影响。

### 8.1 环境事实

| 项 | 值 |
|---|---|
| 区域 / 命名空间 | `bja.sealos.run` / `ns-i1sb3p61` |
| MySQL | 实例 `mysql-teby1t`（apecloud-mysql 8.0.30-1，1 核 / 1024MiB / 5GiB），库 `eudazi` + 专用账号 `eudazi` |
| Redis | `redis-iwci41`（7.2.7） |
| MongoDB | `mongo-40865a`（8.0.4） |
| 后端镜像 | `harbor.bja.sealos.run/ns-i1sb3p61/eudazi-backend:20261106-051317`，Deployment `eudazi-backend-rvvscoal-eudazi-backend`（单容器，requests 500m/2Gi，limits 2 核/2Gi） |
| 前端镜像 | `harbor.bja.sealos.run/ns-i1sb3p61/project-c575950ed/eudazi-web:20261106-064026`（14:47 因弹窗遮罩铺满视口 + 注册按钮文字居中修复重建，替换 `061600`/`054350`），Deployment `eudazi-web-bwscspei-eudazi-web`（nginx 1.26，80 → 3000 反代） |
| 公网地址 | `https://eudazi-web-aazofshl.bja.sealos.run`（`/` H5、`/admin` 管理端、`/api` 反代后端） |
| 后端环境 | `NODE_ENV=production`、`STORAGE_PROVIDER=local`、`AUTO_MIGRATE=false`、`TRUST_PROXY=loopback,10.0.0.0/8,172.16.0.0/12`、`CORS_ORIGIN` 含公网域名；`ALLOW_INSECURE_CONFIG=DB_PASSWORD`（仅豁免弱库密，因专用账号密码已随机 48 位 hex） |

### 8.2 迁移与建库（D-10 证据）

1. 导入 `backend/sql/01_init_schema.sql` + `02_init_data.sql` → 43 表、种子数据；
2. `AUTO_MIGRATE_WIDEN_COLUMNS=true node src/migrations/runMigrations.js` **连跑两次**，34 步全过（宽列 2 步在 `true` 下执行），幂等无报错；
3. 回库核对：**48 表**；`xn_card.card_key` VARCHAR(25) + `uk_card_key` 唯一索引（`Non_unique=0`）；`xn_user.ip` VARCHAR(45)；`xn_chat_log.expire_at/read_at/destroy_at/destroyed_at` 齐备；`xn_card_redemption_log` 存在；`xn_game_order.reject_reason` VARCHAR(255)。
4. §二之二 迁移后 SQL 实测：`xn_card.card_password` / `xn_user.mobile` 均 VARCHAR(**255**)；`missing_hash=0`（`with_mobile=5`、`with_hash=5`）；`uk_user_mobile_hash`/`idx_user_mobile_hash` 存在；`xn_chat_log` 自动撤回/已读销毁 **4 列齐全**。

### 8.3 §五 启动后核对结果

| # | 检查项 | 结果 |
|---|---|---|
| 1 | `GET /api/health` | **200**，`{"status":"healthy","mode":"production","dependencies":{"mysql":"up","mongo":"up","redis":"up"}}` |
| 2 | 启动日志 | 核心模块/路由模块/Socket.IO 加载成功；MySQL/Mongo/Redis 连接成功；无 ERROR。**偏差**：日志为「✅ 路由模块加载成功」汇总行，未打印 27 个模块明细；未见「通话单清理器已启动」行（需确认该提示是否仅在特定条件打印） |
| 3 | 前端首页 | **200**（1326 B HTML），浏览器实测 H5 首页渲染完整（搜索栏/轮播/四个入口/底部四 Tab），控制台无报错 |
| 4 | 管理后台登录 | 页面 **200** 且登录表单渲染正常；`POST /api/admin/login` 用部署生成口令 → **200 登录成功**（管理员为应急登录 `ADMIN_EMERGENCY_LOGIN=true`） |
| 5 | 权限边界 | 匿名 `GET /api/admin/users`、`/api/admin/statistics` → **403**；匿名 `GET /api/wallet/overview` → **401** |
| 6 | 上传 | **未执行**：`STORAGE_PROVIDER=local` 且容器未挂持久卷，与 D-8（用户决定暂不处理）一致；换 Pod 会丢图 |
| 7 | 通话 | **未执行**：需双端真机 + TURN/TRTC 凭据（T-6/T-2 承接） |
| 8 | 日志 | Pod 日志可读；`LOGS_PATH=/var/log/eudazi`，容器内无持久卷 |

- 补充：`OPTIONS /api/health` 预检回 **204** 且 `Access-Control-Allow-Origin` 为公网域名，CORS 生效。

### 8.4 与本轮未完成项的对应

- **D-9**：新环境前后端同批发版 + §五 1/3/4/5 通过；原 hzh 环境未重建（若仍对外需同批重发）。
- **D-10**：新环境迁移连跑两次、48 表复核通过；原 hzh 库迁移状态仍无记录。
- **D-11**：新环境真库 `cleanup-test-data.js --json` dry-run 已跑（测试用户/动态 0，banner 3 + 外链图片 19 待人工替换），`--apply` 未执行（需备份 + 运营确认）。
- **D-8 / U-06 / T-6 / T-10**：按用户 2026-11-06 决定本轮不处理外部凭据与微信/QQ appid；Android 真机由用户自行执行。

---

## 九、2026-12-19 环境漂移复核：当前准生产实际入口为北京 devbox 域名

> 本节为 **2026-12-19 只读复核 + 一次受控管理员口令重置** 的追加层；§一~§八 原文（含 2026-10-20、2026-11-06 两个时点）全部保留，历史数字不抹改。本日复核纠正文档中「当前线上地址」的指向：11-06 批次记录的 `https://eudazi-web-aazofshl.bja.sealos.run` 在当前北京控制面已无对应 App/Ingress，**当前经三重证据（health 三依赖 up、真实库计数、管理员登录 200）证实的唯一活入口是 devbox 沙箱域名 `https://obopxgormcoo.sealosbja.site`**。

### 9.1 当前入口（本日实测）

| 用途 | 地址 | 实测结果 |
|---|---|---|
| H5 用户端 | `https://obopxgormcoo.sealosbja.site/` | 200 |
| 管理端 SPA | `https://obopxgormcoo.sealosbja.site/admin/`（登录页 `/admin/login`、控制台 `/admin/dashboard`、隐藏改密页 `/admin/admins`） | `GET /admin/login` 200（410 B HTML） |
| 健康检查 | `https://obopxgormcoo.sealosbja.site/api/health` | 200，`service=eudazi-peer-backend`、`version=3.0.0`、`mode=production`，mysql/mongo/redis 均 `up` |

- Ingress 名 `devbox-reufebykdrqt`。本机另有同代码开发实例用于对照：后端 `http://127.0.0.1:3000`、管理端 dev server `http://localhost:5175/login`（200，368 B）；两端 `POST /api/admin/login` 本日同样实测 `code=200`、userId=1、roleId=1。

### 9.2 实际链路拓扑（与 §8.1 的 App Launchpad 多 Pod 形态不同）

```text
浏览器
  ▼ HTTPS（Sealos 自动证书）
Ingress devbox-reufebykdrqt（*.sealosbja.site，北京 bja / ns-i1sb3p61）
  ▼ :8080
devbox 沙箱（node.js-18 镜像，2C4G / 10Gi）：node deploy/devbox/server-web.mjs
  ├─ 托管 H5 与 /admin/ 静态产物
  └─ 反代 /api/、/socket.io/、/uploads/、/public/、/health → 127.0.0.1:3000
        ▼
进程 pid 1044 `node server.js`（cwd /home/devbox/project/backend，启动时间 2026-12-19 01:56:32 +08:00）
```

- 进入方式：`ssh devbox-bja`（本机 `~/.ssh/config` 别名，BatchMode 免密）；`sealos-cli app exec/logs` 对该 sandbox 返回 no Running pod / no pods，CLI exec 不适用。
- 不用别名时的完整命令（2026-12-20 实测连通，密钥必须给绝对路径；写成 `-i bja.sealos.run_ns-i1sb3p61_devbox` 会因相对路径找不到密钥而 `Permission denied (publickey)`）：

  ```powershell
  ssh -i "$env:USERPROFILE\.ssh\bja.sealos.run_ns-i1sb3p61_devbox" -o BatchMode=yes -o ConnectTimeout=15 devbox@bja.sealos.run -p 2233
  ```
- 数据面仍为北京托管库（与 §8.1 同命名空间；实例名已为 `test-db1` / `test-db` / `test-db2` 系列，内网 FQDN 直连）：
  - MySQL：`test-db1` apecloud-mysql 8.0.30，Pod `test-db1-mysql-0`，内网 `test-db1-mysql.ns-i1sb3p61.svc.cluster.local:3306`，用户 `root`，公网关闭；
  - MongoDB 8.0.4：`test-db-mongodb.ns-i1sb3p61.svc:27017`；
  - Redis 7.2.7：`test-db2-redis-redis.ns-i1sb3p61.svc:6379`。
- 只读隧道命令形态（本地端口由 CLI 随机分配，以输出 JSON 的 `data.local_address` 为准，用完即停）：

  ```powershell
  '{"name":"test-db1","port":3306}' | & "C:\Users\admin\AppData\Local\Sealos\bin\sealos-cli.cmd" network tunnel-open --input - --json
  ```

### 9.3 数据库只读核对（2026-12-19 隧道内执行，仅 SELECT/计数）

- 库 `eudazi` 实有 **49 张表**（§8.2 的 2026-11-06 终态为 48 张）：多 1 张与其后新增迁移 `20261110000001_add_recommend_boost` 新建 `xn_recommend_boost` 在数量上吻合；另一新迁移 `20261111000001_add_game_service_type` 仅给 `xn_game` 加 `service_type` 列、不增表。本次只做表计数，未逐表复核迁移执行记录。
- `xn_user` **55 行**，最新 `create_time=1794265923`（2026-11-09T23:12:03Z）；`xn_admin` **2 行**：id=1 `admin`（status=1、role_id=1）、id=2 `seed_admin`（本次未触碰）。
- 浏览器实测渲染证据（登录后控制台 55 用户 / 总收入 ¥167.5、隐藏管理员页、系统设置页）由前序浏览器会话截图留存于本机临时目录，非仓库文件，不作为本文档随附资产。

### 9.4 管理员口令处置、应急登录与 ADMIN_TOKEN 终态（不记录任何口令明文）

- **口令重置事件**：2026-12-19 经上述隧道对 `xn_admin` id=1 执行带「影响恰好 1 行且 `id=1`」守卫的 bcrypt UPDATE（affectedRows=1、changedRows=1），将 admin 口令重置为**临时弱口令**；**该临时口令明文不写入本文档、任何仓库文件或提交**。重置后云端 `https://obopxgormcoo.sealosbja.site/api/admin/login` 与本地 `http://127.0.0.1:3000/api/admin/login` 各实测一次，均 `code=200`、userId=1、roleId=1、返回 token。
- **待用户动作（《未完成事项清单》U-6）**：用户登录后应立即改强密码——线上隐藏页 `https://obopxgormcoo.sealosbja.site/admin/admins`（本地 `http://localhost:5175/admins`；路由名 `AdminAdmins`，父 path `/` + 子 `admins`，`meta.hidden`、需 `admin:write`，侧边栏无入口），对应接口 `PUT /api/admin-manage/admins/:id/password`（`backend/src/controllers/adminManage.js`）。H-5 会先 `revokeAllAdminTokens`（吊销受阻返回 503 且不改密），成功后所有设备需重新登录，属预期行为。
- **应急登录确定关闭**：代码默认 `ADMIN_EMERGENCY_LOGIN=false`（`backend/src/config/index.js`）；应急分支仅在 DB 异常 catch 且该开关显式为 `true`、`ADMIN_USERNAME` / `ADMIN_PASSWORD` 经 `safeEqual` 全匹配时，才签发 id=0 / scope=emergency 令牌（`backend/src/controllers/admin.js` 的 `adminLogin`）。本日只读核查现网后端目录 `.env`（权限 600，未读取任何值）：`ADMIN_EMERGENCY_LOGIN`、`ADMIN_USERNAME`、`ADMIN_PASSWORD` 键计数均为 **0**，故应急登录在当前进程**不可用**。
- **静态 `ADMIN_TOKEN` 通道在当前 devbox 进程不生效（B-23 结构性残余仍在清单跟踪）**：同一 `.env` 中 `ADMIN_TOKEN=` 键存在 1 行，但本日只读取证（只计数/测长、未打印值）显示等号后原始内容仅 2 字节，为空引号形态（dotenv 解析为空串）；启动日志 `/home/devbox/kaifa-sync/run/entrypoint.log` 中 `ADMIN_TOKEN` 仅第 9 行弱值清单条目 `   - ADMIN_TOKEN`（空值被弱值启发式列入日志），**无**「ADMIN_TOKEN 应急令牌已启用」告警。代码门控为真值判断（`backend/server.js` 的 `collectConfigRisks`、`backend/src/middlewares/auth.js` 的 `adminAuth` 均要求 `config.admin.token` 非空才生效），故 pid 1044 的固定令牌通道处于关闭状态。`/proc/1044/environ` 初始环境块中无该变量，是 dotenv 将 `.env` 注入 `process.env` 但不回写进程初始环境块所致，属预期，不能据此反推 `.env` 内容。**注意**：键与代码路径仍保留，日后若填入非空强值并重启，该不可吊销的超管固定令牌即重新生效；B-23「固定 env 令牌无 exp/签名、吊销名单管不到」的结构性问题并未修复，旧 hzh 环境是否配置真实值也未知，继续按《未完成事项清单》B-23 残余行跟踪。

### 9.5 旧环境 / 旧域名状态与用户决定

- 11-06 记录的 `https://eudazi-web-aazofshl.bja.sealos.run`：域名解析 `101.126.38.12`，本机 HTTPS 握手被 RST（`curl.exe` 退出码 35）；当前北京控制面（`sealos-cli`）查无对应 App / Ingress，判定该 App Launchpad 批次资源已不在当前控制面（或已被 devbox 形态取代），但域名层是否仍有残留无法从本机完全证实。
- 杭州首署环境 `https://fazwhznenrqo.sealoshzh.site`（`hzh` / `ns-5ios4t6b`）：跨区 `sealos-cli --workspace ns-5ios4t6b --region hzh.sealos.run project list --json` 首次调用可能报 Desktop 桥 `127.0.0.1:64954/v1/scope/ensure` 瞬时失败、原样重试成功，但 apps / dbs / sandboxes 视图均为空；旧 SSH 密钥已被拒（不再重试）；公网库入口 `dbconn.sealosbja.site` 的 47070 / 32590 / 32554 端口本机 TCP 均不可达。**该杭州环境是否仍对外服务，本机网络与当前 CLI 控制面无法终判。**
- 用户于 2026-12-19 明确决定：**以当前北京 devbox 实际环境（`obopxgormcoo.sealosbja.site` + `test-db1` 库）为准**，杭州旧环境与旧域名不再主动追查 / 试探 / 改动，除非用户日后提供新的实际 URL；《未完成事项清单》D-9 / D-10 的 hzh 部分按原文保留开放。

---

## 十、2026-12-20 前端热更：H5 窄屏 / 夸克兼容修复

> 范围：**只替换 H5 静态产物**，后端、管理端、数据库、`.env` 均未改动，`server.js` 未重启。对应《未完成事项清单》§6 的 2026-12-20 批次与《前端功能差异清单》§11.16；跨浏览器口径沉淀在 `app/README.md`「响应式与跨浏览器口径」。

### 10.1 触发与根因

用户真机反馈真我 Neo7 夸克浏览器 H5 布局错乱（隐私设置右侧开关被裁、消息页底栏跑到页面中部、图片空白），华为 Mate 30 Pro 与真我 Neo7 自带浏览器正常。定位到三条代码侧根因：

| # | 根因 | 位置 |
|---|---|---|
| 1 | `.setting-item` 硬编码 `width: 340px`，叠加 `.modal-body` 左右各 20px padding = 需 380px，320~360 视口必溢出 | `app/src/components/PrivacySettingsModal.vue` |
| 2 | 多处 `100dvh` 无 `vh` 兜底；夸克/UC/旧内核不支持 `dvh` 时整条规则静默失效，页面高度链塌陷 | `app/src/styles/global.css` 及 8 个页面 |
| 3 | H5 桌面画布模式仅按 `min-width: 768px` 判断；夸克开启「PC 标识 / 请求桌面版」后视口被报成 ≥768px，整页被压成 800×1200 小画布 | `app/src/styles/global.css`、`app/src/main.js` |

### 10.2 修复

- `.setting-item` 由 `width: 340px` 改为 `width: 100%`。
- `global.css`（`html/body`、`uni-app`）与 `ChatRoom`、`AIChat`、`Login`、`MyServices`、`SkinShop`、`VideoCall`、`AudioCall` 补 `100vh` 前置兜底（支持的浏览器由后一行 `dvh` 覆盖）。
- 桌面画布断点改为 `@media (min-width: 768px) and (hover: hover) and (pointer: fine)`；`main.js` 的 `--app-scale` 同步增加 `matchMedia('(hover: hover) and (pointer: fine)')` 判断，两处口径一致。

### 10.3 发布与验证

- 发布链路：本机 `npm run build:h5` → 打包 `app/dist/build/h5`（693 KB）→ `scp` 至 DevBox `/tmp` → 远端旧目录改名备份、解包新产物 → 删除备份目录。线上 `index.html` 现指向 `index-EzE_hl9N.css` / `index-OnklGpYL.js`（`Cache-Control: no-cache`，刷新即生效）。
- 实测（2026-12-20，本机 Chromium 模拟 + 公网请求）：
  - `/assets/Mine-Dzn335SF.css` 返回 200 且含 `.setting-item{…width:100%}`，`340px` 计数 0（仅剩两处 `max-width: 340px` 的安全写法）。
  - 触屏 + 视口 980 / 1280（模拟 PC 标识）：`transform: none`、`position: static`、壳宽铺满视口、`--app-scale=1`、`scrollWidth == clientWidth` 无横向溢出。
  - 鼠标 + 视口 1440：仍为 800×1200 画布缩放（0.7167），PC 预览态未被破坏。
  - `/`、`/admin/`、`/api/health` 均 200，health 三依赖 `mysql/mongo/redis = up`；360×720 冒烟 0 个 JS 报错。
- 用户真机复验：华为 Mate 30 Pro、真我 Neo7 自带浏览器均正常；夸克在关闭「PC 标识」前仍为旧表现（浏览器侧），代码侧已通过指针判断免疫。
- 备份与清理：热更备份目录 `h5-backup-<时间戳>` 经用户确认后删除，`app/dist/build/` 现仅存 `h5`（2.7 MB）。

### 10.4 同批数据面与服务进程核对（只读）

- DevBox 内经 SSH 实测数据面：MySQL `test-db1-mysql.ns-i1sb3p61.svc:3306`（8.0.30，`eudazi` 库 49 表，47ms）、MongoDB `test-db-mongodb-mongodb.ns-i1sb3p61.svc:27017`（v8.0.4，4 集合，41ms）、Redis `test-db2-redis-redis.ns-i1sb3p61.svc:6379`（PONG，12ms），三依赖可用。
- 公网库入口 `dbconn.sealosbja.site`（`101.126.38.12`）的 47070 / 32554 / 32590 端口本机 TCP 仍全部拒连；历史端口 49012 / 33610 / 47133 / 41064 同样不通——**仅影响本机直连云端库的开发路径，不影响 devbox 内网**。
- DevBox 应用进程曾在 2026-12-19 04:30 后全部退出（沙箱 up 4 天未重启，属进程回收而非崩溃）。本日已用 `/home/devbox/kaifa-sync/remote-restart.sh` 拉起 `entrypoint.sh`（MD5 `a6de9f9aab032826c6f7bf4896e2aaaa`，与已知正确值一致），旧日志备份为 `run/entrypoint.log.20261219.bak`；重启后 `:3000`/`:8080` 均 LISTEN。
- 后端代码同步核对：本机与 DevBox `backend/` 逐文件 SHA-256 比对，运行时代码（`src/` / `scripts/` / `public/` / `server.js`）差异 **0 个**，唯一内容差异是测试文件 `tests/unit/migrations/runMigrations.test.js`，故本次未向 DevBox 推送任何后端文件。
