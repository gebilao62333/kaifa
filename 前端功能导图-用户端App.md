# eu搭子 用户端 App 功能导图

覆盖范围：`app/`（uni-app 迁移版用户端，Vue3 + Pinia + uni 路由兼容层；`frontend/` 旧站已于 2026-10-21 删除，备份见 `.e2e-run/legacy-frontend-backup-2026-10-21/`）｜口径：53 条路由表 + 1 条 NotFound 兜底 / 58 个页面文件（54 条 pages.json 注册，4 个申请表单子组件）/ 41 个服务模块 / 46 个公共组件 / 7 个 composable（2026-11-10 按源码复核）

> 维护记录：2026-11-06 文档体检——§9.3「等级体系」改为「用户身份与权益」（普通用户 / 有效 VIP），§12.6 删除 1–10 等级与 VIP1–VIP5 枚举，与 2026-10-26 用户体系二元化对齐。无代码/路由变更。
>
> 维护记录：2026-11-10 与源码对齐——补齐「我的需求 / 推荐热门 / 我的记录 / 邀请有礼」4 个页面；删除已不存在的 `/tag-manager` 标签管理；预约时段管理已下线，改为整点 + 时长区间重叠校验；VIP 改为月卡/季卡/年卡/永久套餐（无黄金/铂金/钻石分级）；隐私设置入口迁至「我的」页弹窗；设置页通话单价、消息通知开关清单同步；统计口径更新为 41 服务 / 46 组件 / 7 composable。

## 1. 账号与认证
### 1.1 登录注册
- 密码登录
- 短信验证码登录
- 第三方登录：微信、QQ
- 注册账号
- 找回密码 / 重置密码
- 发送短信验证码、手机号格式校验
### 1.2 会话与鉴权
- Token 本地持久化（localStorage + Pinia 持久化插件）
- 路由级鉴权：meta.requiresAuth 显式声明
- 公开路由白名单兜底（Home/Search/Square/PostDetail 等）
- 未登录拦截跳转登录页
- 登录态恢复（initFromStorage）与退出登录清理
### 1.3 实名认证
- 真实姓名、身份证号
- 身份证正反面上传
- 审核状态：未认证 → 审核中 → 认证成功 / 认证未通过
- 重新提交认证
### 1.4 资料完善度提示

## 2. 首页与发现
### 2.1 首页（/home）
- 顶部搜索入口（用户 / 帖子 / 游戏）
- 交友入口（/friend）
- 开屏弹窗与首页轮播 Banner
- 四宫格快捷导航：线下搭子、线上搭子、派单大厅、需求发布
- 热门推荐搭子（含头像框装扮展示）
- 平台公告 / 系统通知
### 2.2 搜索（/search）
- 搜索历史
- 热门搜索词
- 分类浏览：游戏 / 用户 / 帖子
- 结果列表与空态
### 2.3 底部导航
- 首页 / 广场 / 消息（未读角标，99+）/ 我的
- 主 Tab 左右滑动切换、页面转场动画

## 3. 社交动态（广场）
### 3.1 广场信息流（/square）
- 动态列表、点赞、评论入口、发布入口
### 3.2 发布动态（/publish-post）
- 图片 / 视频上传
- 选择位置
- 选择话题标签
- 可见范围（谁可以看）
### 3.3 动态详情（/post-detail/:id）
- 点赞 / 取消点赞
- 评论与回复
- 分享、转发
- 私密动态解锁
- 关注作者 / 已关注状态
### 3.4 我的动态（/my-dynamic）
- 动态列表、删除动态
### 3.5 社交关系
- 我的关注（/follows）
- 我的粉丝（/fans）
- 获赞记录（/likes-records）
- 访客记录（/visitors-records）
### 3.6 用户主页（/user/:id）
- 资料头卡：关注 / 粉丝 / 获赞
- 基本信息、兴趣爱好、擅长游戏、相册
- 服务状态：线上服务、线下服务
- 私信、预约入口

## 4. 搭子服务业务（核心业务域）
### 4.1 服务发现
- 搭子列表（/companion-list）：线上搭子 / 线下搭子分类
- 游戏分类（/game-index）：全部 / 热门 / 新人、关注
- 搭子详情：评分、接单数、服务标签、价格、服务状态
- 入口动作：聊天、立即预约
### 4.2 需求与派单
- 发布需求（/publish-demand）
  - 服务类型：线上搭子 / 线下搭子
  - 选择游戏、服务地点、详细地址
  - 选择日期、开始时间、结束时间、服务时长
  - 预算金额（含建议价提示）
  - 备注信息、协议确认
- 派单大厅（/paidan）：全部 / 最新 / 热门、订单详情、立即接单
- 我的需求（/my-demand）：全部 / 进行中 / 已匹配 / 已完成 / 已取消，需求详情、仅「进行中」可取消
### 4.3 搭子入驻
- 申请服务（/companion-apply）：协议确认 → 线上搭子 / 线下陪伴分流
- 线上搭子申请表
  - 所在城市、技能等级
  - 接单大区、擅长位置、搭子类型
  - 设置价格（币/段）
  - 技能介绍、语音介绍、技能凭证图片
- 线下陪伴申请表
  - 所在城市、技能介绍、价格（币/次）、语音介绍、凭证图片
- 权限引导：相机 / 麦克风 / 相册授权说明与「不使用」降级路径
- 申请状态查询
- 我的服务（/my-services）：服务列表、编辑、上架 / 下架、去申请
### 4.4 订单全流程（/my-order）
- 双视角：我买到的（默认）/ 我接的单（搭子工作台，支持 `?role=companion` 直达）
- 状态机：待接单(0) → 已接单(1) → 进行中(2) → 已完成(3)；另有已取消(4) / 申诉中(5)
- 搭子侧：接单、开始服务
- 用户侧：服务结束确认（触发结算）、取消订单（自动退款）
- 订单评价：星级评分 + 评价内容、已评价展示
- 订单申诉：填写原因提交
- 订单统计
### 4.5 预约体系（/my-reserve）
- 五态：待确认(0) / 已确认(1) / 已拒绝(2) / 已完成(3) / 已取消(4)
- 预约信息：搭子、服务项目、预约时间、预约号、下单时间
- 双视角：我发起的 / 我收到的
- 用户侧：取消预约（≥24h 全退 / ≥12h 退 50% / <12h 不退）、完成服务、联系对方
- 搭子侧：接受预约 / 拒绝（全额退款）、联系对方
- 下单按「整点 + 时长」做区间重叠校验，预约时段占位管理已下线

## 5. 即时通讯 IM
### 5.1 消息中心（/preferred）
- 会话列表、消息与通知分区
- 在线客服入口
- 加载态、空态
### 5.2 交友列表（/friend）
- 用户列表、加载中 / 重新加载 / 暂无用户
### 5.3 聊天室（/chat-room/:id）
- 消息类型：文本、图片、视频、语音、位置、礼物、红包、系统消息
- 输入能力
  - 文本输入与发送
  - 表情面板（分组 / 分页）
  - 语音录制（录制时长展示）
  - 拍照 / 相册 / 视频选择
  - 更多功能面板（图片 / 视频 / 位置 / 礼物 / 红包）
- 位置发送：省 / 市 / 区 / 街道四级选择 + 当前定位
- 消息操作：撤回、复制、转发给好友、发送失败重发、长按菜单
- 会话能力：已读回执、输入中提示、时间分隔与日期分组、滚动加载历史消息
- 隐私能力：时间自动撤回、已读自动销毁（读后 N 秒销毁，对全部消息类型含文字生效）
- 用户操作：查看资料、拉黑、举报
- 媒体增强（仅图片 / 视频，入口在发送面板内，二者互斥）
  - 阅后即焚：对方仅可查看 1 次，看完双方均不可再见；查看器带防截屏提示 + 水印
  - 付费查看：对方支付金币后解锁，未解锁时气泡只显示锁态，会话列表预览脱敏
- 媒体预览：图片预览、视频预览、语音播放
- 互动能力：送礼面板与礼物动效、红包面板
- 通话入口：语音通话、视频通话（展示通话费率）
### 5.4 未读体系
- 会话未读、通知未读、总未读数
- 底部导航消息角标

## 6. 语音 / 视频通话
### 6.1 通话流程
- 发起呼叫、接听、拒接、取消呼叫、挂断
- 通话计时
- 全局来电弹窗
### 6.2 通话状态
- 呼叫中、已接通、已拒接、已取消、已结束、无人接听、异常
### 6.3 技术通道
- TRTC 通道：鉴权、创建房间、进房 / 退房、远端画面渲染
- WebRTC 通道：信令、Offer/Answer、ICE 候选、本地媒体采集
- 自动降级与 P2P 兜底
### 6.4 通话控制
- 麦克风开关、摄像头开关、扬声器切换
### 6.5 通话记录与计费
- 通话历史记录
- 每分钟费用计费

## 7. 礼物与互动
- 礼物列表与赠送
- 礼物背包
- 礼物特效动画
- 红包：发送、领取、红包记录
- 分享弹窗：内容分享

## 8. 钱包与支付
### 8.1 钱包（/wallet）
- 总资产
- 今日概览：今日收入、今日支出
- 累计收入、累计提现
- 收入来源构成与合计
- 交易记录入口：收入 / 支出 / 提现明细
### 8.2 充值（/recharge）
- 充值套餐与自定义金额
- 支付方式：支付宝 / 微信 / 银行卡 / 余额
- 支付金额确认
- 支付网关（/payment-gateway）：卡号密码、金币支付、支付处理中 / 支付成功
- 卡密充值（/card-recharge）：卡密校验与兑换
### 8.3 提现（/withdraw）
- 可提现余额、手续费、提现金额、全部提现
- 提现渠道：支付宝 / 微信零钱 / 银行卡
- 收款信息：收款人姓名、银行卡号、开户银行、支付宝账号、微信账号、收款二维码上传
- 预计到账金额与到账方式
### 8.4 交易记录
- 收入明细（/income-records）：收入总额、笔数、明细
- 支出明细（/expense-records）：支出总额、笔数、明细
- 提现明细（/withdraw-records）：累计提现、提现次数、可提现余额、提现渠道

## 9. 会员与增值特权
### 9.1 VIP 中心（/vip-center）
- 用户身份二元化：仅「普通用户 / 有效 VIP」，不再有黄金 / 铂金 / 钻石分级
- 套餐：VIP 月卡 / 季卡 / 年卡 / 永久（30 / 90 / 365 / 3650 天），各档单价与划线原价
- 专属特权入口：专属头像框、隐身访问、优先匹配、装扮商城（权益文案由后端 `utils/vipBenefits.js` 下发）
- 下单扣金币（含余额二次确认）、当前 VIP 到期时间、VIP 订单列表与状态查询
### 9.2 特权落地页
- 专属头像框（/avatar-frame）：头像框预览与使用
- 隐身访问（/stealth-visit）：隐身模式、隐藏在线状态、隐身浏览动态、屏蔽通知提醒、规则说明
- 优先匹配（/priority-matching）：优先队列、预计匹配时间、匹配设置（优先推送 / 智能推荐 / 自动接单 / 同城优先）、数据统计
- 装扮商城（/skin-shop）：头像框、聊天气泡、主题皮肤，购买与使用
### 9.3 用户身份与权益
- 用户身份二元化：普通用户 / 有效 VIP（判定 `vip=1` 且 `vip_expire_time > now`，2026-10-26 起生效）
- VIP 权益边界：隐身访问 / 优先匹配 / vipOnly 装扮 / 相册 50 张；全员可用：签名 / 带图发帖 / 相册 20 张 / 免费装扮
- 用户偏好设置持久化（特权开关）
### 9.4 推荐热门（/recommend-hot）
- 推荐场景：首页推荐 / 交友推荐 / 线下推荐 / 线上推荐（可用场景与每小时单价由后端下发）
- 时长档位 1~12 小时，按「每小时单价 × 时长」计算总价
- 确认后立即扣除金币；同场景已有进行中热门订单时，新订单从原到期时间顺延叠加
- 生效期内对应推荐位卡片置顶展示

## 10. 个人中心
### 10.1 我的（/mine）
- 资料头卡：关注 / 粉丝 / 获赞 / 访客
- 功能宫格（15 项）：我的钱包、邀请有礼、我的订单、我的需求、我的服务、申请服务、我的动态、我的相册、我的预约、我的举报、VIP 会员、我的记录、隐私设置、设置、推荐热门
### 10.2 编辑资料（/edit-profile）
- 基本信息：头像、昵称、性别、生日、所在地区、身高、职业、个人介绍、个性签名
- 社交信息：微信号、手机号、邮箱
- 兴趣爱好、擅长游戏、搭子价格
- 主页装扮：主页背景、个人标签
- 认证信息：实名认证、VIP 会员
- 资料完善度、主页预览
### 10.3 我的相册（/my-album）
- 照片列表、浏览数、获赞数
- 添加照片、删除照片
- 隐私设置
### 10.4 设置（/settings）
- 账号与安全：编辑资料、实名认证（后台开关控制）、更换手机号、修改密码
- 通用设置：消息通知、深色模式、VIP 设置、语音通话单价、视频通话单价、清理缓存
- 消息通知开关：私信、点赞、评论、关注、系统、订单、礼物、活动、预约（服务端偏好优先，本地离线兜底）
- 其他：关于我们、意见反馈、退出登录
- 隐私设置已迁至「我的」页九宫格弹窗（PrivacySettingsModal）：显示在线状态、显示位置信息、允许访客记录、允许被搜索、时间自动撤回、已读自动销毁
### 10.5 举报（/my-reports）
- 举报提交（举报类型、原因）
- 我的举报列表、举报详情
- 处理状态与处理结果、提交时间
### 10.6 意见反馈（/feedback）
- 反馈类型、反馈内容、上传图片、联系方式
- 我的反馈记录
### 10.7 我的记录（/records-center）
- 六个 Tab：礼物背包、红包记录、支付记录、通话记录、订单统计、黑名单
- 各 Tab 独立加载与空态文案，返回本页时静默刷新当前 Tab
### 10.8 邀请有礼（/invite-reward）
- 邀请码由后端 Redis 生成、7 天 TTL，展示倒计时；归零自动静默刷新，另提供手动刷新
- 邀请链接复制、邀请二维码（受后台开关控制，可保存下载）
- 邀请统计：已邀请好友数、累计奖励金币；邀请规则说明
### 10.9 客服与平台信息
- 在线客服（/customer-service）：客服会话、客服人员、其他渠道、客服热线、常见问题
- 关于我们（/about-us）：用户协议、隐私政策、版本更新、给我们评分、联系客服、公司信息
- 404 页面（兜底）

## 11. AI 陪聊（虚拟用户）
- 虚拟人列表（/ai-chat）：列表、加载态、空态
- AI 聊天（/ai-chat/:id）：消息发送、聊天记录
- 清空上下文
- 虚拟用户信息查询与状态

## 12. 平台与基础设施
### 12.1 状态管理（Pinia）
- user-info：token、登录态、用户资料（余额、VIP 到期时间、关注 / 粉丝 / 获赞数、装扮）、平台配置、UI 状态
- chat：会话列表、消息列表、未读数（会话 / 通知 / 总计）、消息分页、Socket 连接状态
### 12.2 网络与实时通信
- 服务层 41 个模块统一封装业务接口
- Socket 长连接：连接 / 心跳 / 重连、typing、private_message、message:read、revoke_message
- P2P 浏览器直传与升级兜底
- 网络状态监听与离线提示
### 12.3 全局组件（main.js 挂载 GlobalUI）
- GlobalUI 统一挂载：BottomNav、Toast、ConfirmDialog、IncomingCall、NetworkStatus、SplashPopup、全屏错误兜底
- 主 Tab 左右滑动切换（Home / Square / Preferred / Mine），全屏页与弹层打开时隐藏底栏
- 路由守卫、未登录重定向、启动时加载平台公告与开屏配置
### 12.4 业务公共组件
- 布局与基础：PageLayout、NavBar、SectionPanel、ListCard / ListRow、MenuTile、ChipTabs、StateBlock、SkeletonBlock
- 业务卡片：CompanionCard、PostCard、UserCard、RecordCard、StatTile、SummaryCard、ToggleRow、FormField、PermissionGuide
- 弹层：CenterModal、ConfirmDialog、PrivacySettingsModal、ReserveModal、RedPacketPanel、SharePopup、MediaSendOptions、BurnMediaViewer、ImageSourceSheet、BreakdownSheet、report-modal、gift-list
- 其他：AppIcon、NavIcon、SafeImage、HomeBanner、HomeQuickNav、HomeRecommend、HomeGuessLike、HomeNotice、IncomingCall
### 12.5 体验与兼容
- 路由懒加载 + 图片懒加载指令 + 图片兜底
- 开屏屏与启动流程
- 页面转场动画、导航动画、深色模式
- PC 端响应式适配
- 媒体权限引导（相机 / 麦克风 / 相册）与降级方案
### 12.6 声明式常量
- 订单状态枚举 `utils/orderStatus`（0 待接单 / 1 已接单 / 2 进行中 / 3 已完成 / 4 已取消 / 5 申诉中）
- 预约状态枚举（0 待确认 / 1 已确认 / 2 已拒绝 / 3 已完成 / 4 已取消）
- 通话 / 审核状态枚举
- 消息类型枚举（文本 / 图片 / 视频 / 音频 / 位置 / 礼物 / 红包 / 系统）
- 用户身份枚举（普通用户 / 有效 VIP，`utils/vipStatus.isVipActive`）
- 正则校验（手机号 / 邮箱 / 身份证）、分页与定时器策略（`common/constants.TIMERS`）
- 币值与提现常量（`utils/currency`：金币单位、最低提现 100、手续费 5%、10 金币 = 1 元）

## 附录 A：页面 / 路由索引
### 主流程页面
- /home 首页 — homeService
- /square 广场 — circleService
- /preferred 消息 — chatStore / chatService
- /mine 我的 — userStore
- /login 登录 — userStore
- /search 搜索 — homeService / searchService
- /friend 交友列表 — homeService
### 社交内容
- /post-detail/:id 动态详情 — circleService
- /publish-post 发布动态 — circleService / tagService / regionService
- /my-dynamic 我的动态 — circleService
- /user/:id 用户主页 — authService / reserveService / gamesService
- /follows 我的关注 — authService
- /fans 我的粉丝 — authService
- /likes-records 获赞记录 — authService
- /visitors-records 访客记录 — authService
### 搭子服务
- /companion-list 搭子列表 — homeService
- /game-index 游戏分类 — gamesService
- /paidan 派单大厅 — gamesService
- /publish-demand 发布需求 — demandService
- /my-demand 我的需求 — demandService
- /companion-apply 申请服务 — regionService / gamesService / uploadService
- /my-services 我的服务 — gamesService / uploadService
- /my-order 我的订单 — orderService
- /my-reserve 我的预约 — reserveService
### IM 与通话
- /chat-room/:id 聊天室 — chatService / giftService / socketService
- /call/:id/audio 语音通话 — callService / webrtcCallService / trtcRoomService
- /call/:id/video 视频通话 — callService / webrtcCallService / trtcRoomService
### 钱包与支付
- /wallet 钱包 — walletService
- /recharge 充值 — payService
- /card-recharge 卡密充值 — payService
- /payment-gateway 支付网关 — payService
- /withdraw 提现 — walletService / payService
- /income-records 收入明细 — walletService
- /expense-records 支出明细 — walletService
- /withdraw-records 提现明细 — walletService
### 会员与特权
- /vip-center VIP 中心 — vipService
- /avatar-frame 专属头像框 — userPrefService
- /stealth-visit 隐身访问 — userPrefService
- /priority-matching 优先匹配 — userPrefService
- /skin-shop 装扮商城 — skinService
- /recommend-hot 推荐热门 — recommendBoostService
### 个人中心
- /edit-profile 编辑资料 — authService / uploadService / regionService
- /my-album 我的相册 — albumService
- /settings 设置 — notificationService / userPrefService
- /real-name 实名认证 — authService / uploadService
- /my-reports 我的举报 — reportService
- /feedback 意见反馈 — feedbackService
- /records-center 我的记录 — giftService / payService / callService / gamesService / authService
- /invite-reward 邀请有礼 — inviteService
- /customer-service 在线客服 — 静态页
- /about-us 关于我们 — 静态页
### AI 与兜底
- /ai-chat 虚拟人列表 — virtualUserService
- /ai-chat/:id AI 聊天 — virtualUserService
- /* 404 页面

## 附录 B：梳理结论与关注点
- 业务主线：找搭子/找游戏搭子 → 沟通（IM / 通话）→ 下单 / 预约 → 履约 → 评价与结算（钱包 / 提现），社交动态与 VIP 特权作为留存与变现的两条侧翼。
- 三大变现路径：搭子订单抽成与金币消耗、VIP 会员与装扮商城、礼物与红包互动。
- 权限设计：用户端以「路由 meta.requiresAuth + 公开白名单」实现页面级鉴权，真正的接口鉴权在后端。
- 工程观察：58 个页面文件中有 4 个（OnlineApplyForm / OfflineApplyForm / OnlineCompanion / OfflineCompanion）不是独立路由，而是「申请服务」页内嵌的子表单视图；标签管理页（原 /tag-manager）已从路由与页面目录移除。
- 迁移状态（2026-10-21）：结构层 1:1 已迁移；App 端聊天选图/录音/定位/剪贴板/分享/预览/网络状态/表单 picker 等均已补 uni 能力分支；列表/详情页 32 个通过 onShow 静默刷新；剩余差异见《前端功能差异清单》§11.8。
- 页面体量 TOP5（2026-11-10 实测）：ChatRoom（4228 行）、EditProfile（2380 行）、PublishDemand（1823 行）、MyServices（1749 行）、CompanionApply（1509 行），是后续拆分重构的重点。
