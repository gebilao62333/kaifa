// ==================== MySQL 模型 ====================
const User = require('./mysql/User');
const ChatLog = require('./mysql/ChatLog');
const ChatSession = require('./mysql/ChatSession');
const Gift = require('./mysql/Gift');
const GiftBag = require('./mysql/GiftBag');
const GiftLog = require('./mysql/GiftLog');
const OrderChong = require('./mysql/OrderChong');
const Game = require('./mysql/Game');
const GameOrder = require('./mysql/GameOrder');
const CompanionProfile = require('./mysql/CompanionProfile');
const Post = require('./mysql/Post');
const PostLike = require('./mysql/PostLike');
const UserVisit = require('./mysql/UserVisit');
const UserPref = require('./mysql/UserPref');
const PostComment = require('./mysql/PostComment');
const PostUnlock = require('./mysql/PostUnlock');
// 图片/视频付费查看交易记录（阅后即焚/付费查看）
const MediaUnlock = require('./mysql/MediaUnlock');
const UserFollow = require('./mysql/UserFollow');
const RedPacket = require('./mysql/RedPacket');
const RedPacketLog = require('./mysql/RedPacketLog');
const Report = require('./mysql/Report');
const Reserve = require('./mysql/Reserve');

const Demand = require('./mysql/Demand');
const CallRecord = require('./mysql/CallRecord');
const CallBilling = require('./mysql/CallBilling');
const Banner = require('./mysql/Banner');
const SplashScreen = require('./mysql/SplashScreen');
const RechargePackage = require('./mysql/RechargePackage');
const Card = require('./mysql/Card');
// 卡密核销流水（B-18：谁/何时/哪张卡/多少金币）
const CardRedemptionLog = require('./mysql/CardRedemptionLog');
const Withdraw = require('./mysql/Withdraw');
const VirtualUser = require('./mysql/VirtualUser');
const VirtualChatHistory = require('./mysql/VirtualChatHistory');
const VirtualUserTag = require('./mysql/VirtualUserTag');
const VirtualUserTagRelation = require('./mysql/VirtualUserTagRelation');
const VipPackage = require('./mysql/VipPackage');
const VipOrder = require('./mysql/VipOrder');
const AlbumPhoto = require('./mysql/AlbumPhoto');
const AlbumLike = require('./mysql/AlbumLike');
const MediaAsset = require('./mysql/MediaAsset');
const Feedback = require('./mysql/Feedback');
const Admin = require('./mysql/Admin');
const AdminRole = require('./mysql/AdminRole');
const SystemSettings = require('./mysql/SystemSettings');
// 《未完成事项清单》B-3：平台公告落库
const Notice = require('./mysql/Notice');
// 管理端操作日志（全局暂停开关等强操作留痕）
const AdminOperationLog = require('./mysql/AdminOperationLog');
// 钱包资金流水（提现扣款/退款账本，T-3 对账依据）
const WalletLog = require('./mysql/WalletLog');
// 推荐热门（上热门）购买记录：场景 × 1~12 小时置顶展示
const RecommendBoost = require('./mysql/RecommendBoost');

// ==================== MongoDB 模型 ====================
const ChatMessage = require('./mongo/ChatMessage');
const Notification = require('./mongo/Notification');
const UserBlock = require('./mongo/UserBlock');
const UserSession = require('./mongo/UserSession');

module.exports = {
  // MySQL
  User,
  ChatLog,
  ChatSession,
  Gift,
  GiftBag,
  GiftLog,
  OrderChong,
  Game,
  GameOrder,
  CompanionProfile,
  Post,
  PostLike,
  UserVisit,
  UserPref,
  PostComment,
  PostUnlock,
  MediaUnlock,
  UserFollow,
  RedPacket,
  RedPacketLog,
  Report,
  Reserve,
  Demand,
  CallRecord,
  CallBilling,
  Banner,
  SplashScreen,
  RechargePackage,
  Card,
  CardRedemptionLog,
  Withdraw,
  VirtualUser,
  VirtualChatHistory,
  VirtualUserTag,
  VirtualUserTagRelation,
  AlbumPhoto,
  AlbumLike,
  MediaAsset,
  Feedback,
  SystemSettings,
  Notice,
  AdminOperationLog,
  WalletLog,
  RecommendBoost,
  VipPackage,
  VipOrder,
  Admin,
  AdminRole,
  // MongoDB
  ChatMessage,
  Notification,
  UserBlock,
  UserSession
};
