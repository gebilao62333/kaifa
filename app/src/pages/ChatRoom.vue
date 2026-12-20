<template>
  <view class="chat-room">
    <view class="header">
      <view class="back-btn" aria-label="返回" @click="goBack">
        <AppIcon name="chevron-left" :size="18" />
        <text>返回</text>
      </view>

      <view class="header-user" @click="goUserProfile">
        <view class="avatar-mini avatar-frame" :style="avatarFrameStyle">
          <SafeImage class="avatar-mini-img" :src="userInfo.avatar" alt="" :fallback="userInfo.nickName" mode="aspectFill" />
        </view>
        <view class="header-user-info">
          <view class="header-name-row">
            <text class="nickname">{{ userInfo.nickName }}</text>
          </view>
          <view class="header-status" :class="{ online: userInfo.isOnline }">
            <text class="status-dot"></text>
            <text>{{ userInfo.isOnline ? '在线' : '离线' }}</text>
          </view>
        </view>
      </view>

      <view class="header-icon-btn" role="button" aria-label="更多" @click="showMoreMenu = true">
        <AppIcon name="more-horizontal" :size="20" />
      </view>
    </view>
    
    <view class="messages" ref="messagesRef" @scroll="handleScroll">
      <view class="date-divider" v-if="showDateDivider">
        <text>{{ currentDateText }}</text>
        <text v-if="firstMessageTime" class="divider-time">{{ firstMessageTime }}</text>
      </view>

      <view v-if="messages.length === 0 && !loadingMessages" class="empty-chat">
        <AppIcon class="empty-icon" name="message" :size="48" />
        <view>暂无消息，发送一条消息开始聊天吧</view>
      </view>
      
      <view v-for="(msg, index) in messages" :key="msg.id" :class="['message', msg.isOwn ? 'own' : 'other']">
        <view class="avatar-wrap-frame" :class="[msg.isOwn ? 'own' : 'other']" :style="msg.isOwn ? {} : avatarFrameStyle">
          <SafeImage class="avatar" :src="msg.isOwn ? myInfo.avatar : userInfo.avatar" alt="" :fallback="msg.isOwn ? myInfo.nickName : userInfo.nickName" mode="aspectFill" />
        </view>
        <view class="content">
          <view
            class="bubble"
            :class="{ 'bubble-system': msg.type === 'system' }"
            @click="handleMessageClick(msg)"
            @contextmenu.prevent="showMessageMenu(msg, $event)"
          >
            <template v-if="msg.type === 'text'">
              {{ msg.content }}
            </template>
            <template v-else-if="msg.type === 'image'">
              <!-- 阅后即焚已焚毁：双方都只看到占位（发送方据此知道「已查看」） -->
              <view v-if="msg.burnViewed && msg.burnAfterRead" class="burn-done">
                <AppIcon name="flame" :size="18" />
                <text>{{ msg.isOwn ? '已查看 · 内容已焚毁' : '内容已焚毁' }}</text>
              </view>
              <!-- 付费未解锁：只展示价格与解锁入口，不渲染原图 -->
              <view v-else-if="msg.locked" class="media-lock" @click.stop="confirmUnlockPaidMessage(msg)">
                <AppIcon name="lock" :size="26" />
                <text class="media-lock-price">支付 {{ msg.payPrice }} 金币解锁</text>
                <text class="media-lock-tip">点击支付后查看图片</text>
              </view>
              <view v-else class="media-wrap">
                <SafeImage mode="aspectFill" class="image-msg" :src="msg.content" :fallback="'图片'" @click.stop="openMediaMessage(msg)" />
                <view v-if="msg.burnAfterRead && !msg.isOwn" class="media-burn-flag">
                  <AppIcon name="flame" :size="12" /><text>阅后即焚</text>
                </view>
                <view v-if="msg.isOwn && msg.payPrice > 0" class="media-paid-flag">
                  <AppIcon name="coins" :size="12" /><text>{{ msg.paidUnlocked ? '已解锁' : '待支付' }} {{ msg.payPrice }}金币</text>
                </view>
                <!-- 上传进度：发送中在气泡上盖进度条与百分比 -->
                <view v-if="msg.isOwn && msg.status === 'sending'" class="media-progress">
                  <view class="media-progress-bar">
                    <view class="media-progress-inner" :style="{ width: (Number(msg.progress) || 0) + '%' }"></view>
                  </view>
                  <text class="media-progress-text">{{ Number(msg.progress) || 0 }}%</text>
                </view>
              </view>
            </template>
            <template v-else-if="msg.type === 'video'">
              <view v-if="msg.burnViewed && msg.burnAfterRead" class="burn-done">
                <AppIcon name="flame" :size="18" />
                <text>{{ msg.isOwn ? '已查看 · 内容已焚毁' : '内容已焚毁' }}</text>
              </view>
              <view v-else-if="msg.locked" class="media-lock" @click.stop="confirmUnlockPaidMessage(msg)">
                <AppIcon name="lock" :size="26" />
                <text class="media-lock-price">支付 {{ msg.payPrice }} 金币解锁</text>
                <text class="media-lock-tip">点击支付后观看视频</text>
              </view>
              <view v-else class="media-wrap">
                <view class="video-msg" @click.stop="openMediaMessage(msg)">
                  <!-- H5：image 标签无法解析视频流（只会裂图走占位），用 <video preload="metadata">
                       直接渲染首帧，本地 blob 与远端 mp4 都能出预览；无 controls，点击冒泡到预览。
                       uni-video 内部绝对定位不撑高度，必须显式给宽高比，否则盒子塌缩看不到画面 -->
                  <video v-if="!isApp" class="video-thumbnail" :style="{ aspectRatio: msg.videoRatio || '16 / 9' }" :src="msg.thumbnail || msg.content" preload="metadata" muted playsinline disablepictureinpicture></video>
                  <!-- App 端没有真实视频缩略图：本地临时路径或视频直链塞进 image 都会裂图，改深色占位 -->
                  <view v-else class="video-thumbnail video-thumbnail-placeholder"></view>
                  <AppIcon class="video-play-icon" name="play" :size="32" />
                  <text v-if="formatVideoDuration(msg.duration)" class="video-duration">{{ formatVideoDuration(msg.duration) }}</text>
                </view>
                <view v-if="msg.burnAfterRead && !msg.isOwn" class="media-burn-flag">
                  <AppIcon name="flame" :size="12" /><text>阅后即焚</text>
                </view>
                <view v-if="msg.isOwn && msg.payPrice > 0" class="media-paid-flag">
                  <AppIcon name="coins" :size="12" /><text>{{ msg.paidUnlocked ? '已解锁' : '待支付' }} {{ msg.payPrice }}金币</text>
                </view>
                <view v-if="msg.isOwn && msg.status === 'sending'" class="media-progress">
                  <view class="media-progress-bar">
                    <view class="media-progress-inner" :style="{ width: (Number(msg.progress) || 0) + '%' }"></view>
                  </view>
                  <text class="media-progress-text">{{ Number(msg.progress) || 0 }}%</text>
                </view>
              </view>
            </template>
            <template v-else-if="msg.type === 'audio'">
              <view class="audio-msg" @click.stop="toggleAudio(msg)">
                <AppIcon
                  class="icon"
                  :class="{ playing: playingAudioId === msg.id }"
                  :name="playingAudioId === msg.id ? 'pause' : 'volume-2'"
                  :size="18"
                />
                <view class="waveform" v-if="playingAudioId === msg.id">
                  <text v-for="i in 5" :key="i" class="bar" :style="{ animationDelay: `${i * 0.1}s` }"></text>
                </view>
                <text class="duration">{{ msg.duration }}''</text>
              </view>
            </template>
            <template v-else-if="msg.type === 'location'">
              <view class="location-msg">
                <view class="location-map">
                  <AppIcon class="location-icon" name="map-pin" :size="26" />
                </view>
                <view class="location-info">
                  <text class="location-title">{{ msg.title }}</text>
                  <text class="location-address">{{ msg.content }}</text>
                </view>
              </view>
            </template>
            <template v-else-if="msg.type === 'gift'">
              <view class="gift-msg" :class="{ 'gift-msg-luxury': msg.giftType === 1 }">
                <text class="gift-msg-badge" v-if="msg.giftType === 1">豪华</text>
                <SafeImage mode="aspectFit" v-if="msg.icon && /^https?:/.test(msg.icon)" class="gift-icon-img" :src="msg.icon" :fallback="msg.name || '礼物'" />
                <text v-else class="gift-icon">{{ msg.icon }}</text>
                <text class="gift-content">赠送了 {{ msg.count }} 个 {{ msg.name }}</text>
              </view>
            </template>
            <template v-else-if="msg.type === 'redpacket'">
              <view
                class="redpacket-msg"
                :class="{ opened: msg.packetReceived, expired: msg.packetExpired }"
                @click.stop="openRedPacket(msg)"
              >
                <view class="redpacket-icon"><AppIcon name="red-packet" :size="32" /></view>
                <view class="redpacket-content">
                  <text class="redpacket-title">{{ msg.message }}</text>
                  <text class="redpacket-info">
                    普通红包 · {{ msg.count }} 个 · {{ msg.amount }} 金币
                  </text>
                  <text class="redpacket-status" v-if="msg.packetReceived">
                    已领取 {{ formatAmount(msg.packetAmount) }} 金币
                  </text>
                  <text class="redpacket-status expired" v-else-if="msg.packetExpired">
                    已过期或已领完
                  </text>
                  <text class="redpacket-status" v-else-if="msg.isOwn">你发出的红包</text>
                  <text class="redpacket-status tap" v-else>点击领取</text>
                </view>
              </view>
            </template>
            <template v-else-if="msg.type === 'system'">
              <text class="system-text">{{ msg.content }}</text>
            </template>
            <template v-else-if="msg.status === 'recalled'">
              <text class="recalled-text">消息已撤回</text>
            </template>
          </view>
          <!-- 时间与发送状态放在消息内容右下角；首条消息的时间已并到上方日期分隔条 -->
          <view class="message-meta" v-if="(index > 0 && shouldShowTime(index)) || (msg.isOwn && msg.status)">
            <text class="time" v-if="index > 0 && shouldShowTime(index)">{{ formatTime(msg.createTime) }}</text>
            <view class="status">
              <view v-if="msg.isOwn" class="send-status">
                <text v-if="msg.status === 'sending'">发送中…</text>
                <text v-else-if="msg.status === 'failed'" class="failed" @click="retrySend(msg)">发送失败</text>
                <AppIcon v-else-if="msg.status === 'sent'" name="check" :size="14" />
                <text v-else-if="msg.status === 'read'" class="read-icon">已读</text>
              </view>
            </view>
          </view>
        </view>
      </view>
      
      <view v-if="typing" class="typing-indicator">
        <view class="typing-dots">
          <text></text>
          <text></text>
          <text></text>
        </view>
        <text>{{ userInfo.nickName }}正在输入…</text>
      </view>
    </view>
    
    <view v-if="showMoreMenu" class="modal" @click="showMoreMenu = false">
      <view class="more-menu" @click.stop>
        <view class="menu-item" @click="goUserProfile">查看资料</view>
        <view class="menu-item" @click="blockUser">拉黑</view>
        <view class="menu-item" @click="openReport">举报</view>
        <view class="menu-item cancel" @click="showMoreMenu = false">取消</view>
      </view>
    </view>

    <view v-if="showMessageContextMenu" class="modal" @click.self="showMessageContextMenu = false">
      <view ref="contextMenuRef" class="context-menu" :style="contextMenuStyle">
        <view class="context-item" v-if="selectedMessage?.isOwn" @click="revokeMessage(selectedMessage)">撤回</view>
        <view class="context-item" v-if="selectedMessage && !selectedMessage.isOwn && selectedMessage.type !== 'system'" @click="openReportMessage(selectedMessage)">举报</view>
        <view class="context-item" @click="copyMessage(selectedMessage)">复制</view>
        <view class="context-item" @click="forwardMessage(selectedMessage)">转发</view>
        <!-- 下载/保存：阅后即焚与未解锁内容在 downloadMedia 内会明确拒绝 -->
        <view
          class="context-item"
          v-if="selectedMessage && (selectedMessage.type === 'image' || selectedMessage.type === 'video')"
          @click="downloadAndClose(selectedMessage)"
        >下载</view>
        <view class="context-item cancel" @click="showMessageContextMenu = false">取消</view>
      </view>
    </view>
    
    <view class="bottom-bar">
      <view class="voice-btn" @click="toggleVoice">
        <AppIcon :name="isVoice ? 'keyboard' : 'mic'" :size="22" />
      </view>
      <view class="input-wrapper">
        <input 
          v-if="!isVoice" 
          class="text-input" 
          type="text" 
          v-model="text" 
          placeholder="请输入消息" 
          @keyup.enter="sendText"
          @input="handleInput"
        />
        <view v-else class="voice-input">
          <view class="record-indicator" :class="{ recording: isRecording }"
            @touchstart.prevent="startRecord"
            @touchend.prevent="endRecord"
            @touchcancel="endRecord"
            @mousedown.prevent="startRecord"
            @mouseup="endRecord"
            @mouseleave="endRecord">
            <AppIcon class="record-icon" :name="isRecording ? 'record-dot' : 'mic'" :size="20" />
            <text class="record-text">{{ isRecording ? '松开发送' : '按住录音' }}</text>
            <text class="record-time" v-if="isRecording">{{ recordDuration }}</text>
          </view>
        </view>
      </view>
      <!-- 移动端软键盘的回车不一定触发 keyup.enter：有内容时显示发送按钮，避免发不出消息 -->
      <view v-if="!isVoice && text && text.trim()" data-testid="chat-send" class="send-btn" @click="sendText">发送</view>
      <view class="emoji-btn" @click="toggleEmoji"><AppIcon name="smile" :size="22" /></view>
      <view class="add-btn" @click="toggleAdd"><AppIcon name="plus" :size="22" /></view>
    </view>
    
    <view v-if="showEmoji" class="emoji-panel">
      <view class="emoji-tabs">
        <text 
          v-for="(tab, index) in emojiTabs" 
          :key="index" 
          :class="['tab', { active: activeEmojiTab === index }]"
          @click="activeEmojiTab = index"
        ><AppIcon :name="tab" :size="20" /></text>
      </view>
      <view class="emoji-content">
        <view class="emoji-item" v-for="emoji in currentEmojis" :key="emoji" @click="selectEmoji(emoji)">
          {{ emoji }}
        </view>
      </view>
    </view>
    
    <!-- 「+」功能面板：底部浮层，样式与「发送图片」面板保持一致 -->
    <transition name="add-sheet">
      <view
        v-if="showAdd"
        class="add-panel-mask"
        :style="{ bottom: addPanelBottom + 'px' }"
        @click.self="showAdd = false"
      >
        <view class="add-panel" @click.stop>
          <view class="add-item" @click="selectImage"><AppIcon name="camera" :size="22" /><text>图片</text></view>
          <view class="add-item" @click="selectVideo"><AppIcon name="video" :size="22" /><text>视频</text></view>
          <view class="add-item" @click="makeCall"><AppIcon name="phone" :size="22" /><text>语音通话</text><text class="add-price" v-if="callRates.voicePrice">{{ callRates.voicePrice }} 金币/分钟</text></view>
          <view class="add-item" @click="makeVideoCall"><AppIcon name="video" :size="22" /><text>视频通话</text><text class="add-price" v-if="callRates.videoPrice">{{ callRates.videoPrice }} 金币/分钟</text></view>
          <view class="add-item" @click="selectLocation"><AppIcon name="map-pin" :size="22" /><text>位置</text></view>
          <view class="add-item" @click="selectGift"><AppIcon name="gift" :size="22" /><text>礼物</text></view>
          <view class="add-item" @click="selectRedPacket"><AppIcon name="red-packet" :size="22" /><text>红包</text></view>
        </view>
      </view>
    </transition>

    <!-- 图片/视频发送选项：原图上传 / 阅后即焚 / 付费查看（金额自定义） -->
    <MediaSendOptions
      :visible="showMediaOptions"
      :media-type="pendingMedia ? pendingMedia.type : 'image'"
      :preview-url="pendingMedia ? pendingMedia.previewUrl : ''"
      :file-name="pendingMedia ? pendingMedia.fileName : ''"
      :file-size="pendingMedia ? pendingMedia.fileSize : 0"
      :width="pendingMedia ? pendingMedia.width : 0"
      :height="pendingMedia ? pendingMedia.height : 0"
      :duration="pendingMedia ? pendingMedia.durationSec : 0"
      @pick="onMediaPick"
      @cancel="onMediaOptionsCancel"
      @confirm="onMediaOptionsConfirm"
    />

    <!-- 语音/视频通话确认：底部弹层，先展示单价与余额再发起 -->
    <transition name="add-sheet">
      <view v-if="callConfirm.visible" class="add-panel-mask" @click.self="closeCallConfirm">
        <view class="call-confirm" @click.stop>
          <view class="call-confirm-head">
            <text class="call-confirm-title">{{ callTypeText }}</text>
            <view class="call-confirm-close" @click="closeCallConfirm"><AppIcon name="x" :size="18" /></view>
          </view>
          <view class="call-confirm-info">
            <view class="call-confirm-row">
              <text class="call-confirm-label">呼叫对方</text>
              <text class="call-confirm-value">{{ userInfo.nickName || '对方' }}</text>
            </view>
            <view class="call-confirm-row">
              <text class="call-confirm-label">通话单价</text>
              <text class="call-confirm-value price">{{ callPrice > 0 ? callPrice + ' 金币/分钟' : '免费' }}</text>
            </view>
            <view class="call-confirm-row">
              <text class="call-confirm-label">金币余额</text>
              <text class="call-confirm-value">{{ userBalance.toFixed(2) }} 金币</text>
            </view>
          </view>
          <text class="call-confirm-tip" v-if="callPrice > 0">通话按分钟计费，余额不足时自动结束</text>
          <text class="call-confirm-tip" v-else>本次通话免费</text>
          <view class="call-confirm-footer">
            <view class="call-confirm-btn cancel" @click="closeCallConfirm">取消</view>
            <view class="call-confirm-btn confirm" @click="confirmCall">开始通话</view>
          </view>
        </view>
      </view>
    </transition>

    <!-- 阅后即焚安全查看器：防截屏提示/拦截 + 看完即焚 -->
    <BurnMediaViewer
      :visible="showBurnViewer"
      :media-type="burnMedia.type"
      :url="burnMedia.url"
      :watermark-text="burnWatermark"
      @viewed="onBurnViewed"
      @close="onBurnClose"
      @blocked="onBurnBlocked"
    />

    <view v-if="showImagePreview" class="modal" @click.self="showImagePreview = false">
      <view class="image-preview">
        <SafeImage class="preview-img" mode="aspectFit" :src="previewImageUrl" :fallback="'图片'" style="width:90vw;height:80vh;" />
        <AppIcon class="close-btn" name="x" :size="24" @click="showImagePreview = false" />
      </view>
    </view>

    <view v-if="showVideoPreview" class="modal" @click.self="showVideoPreview = false">
      <view class="video-preview">
        <video :src="previewVideoUrl" controls autoplay></video>
        <AppIcon class="close-btn" name="x" :size="24" @click="showVideoPreview = false" />
      </view>
    </view>

    <CenterModal
      :model-value="showLocationSelector"
      title="选择位置"
      :teleport="false"
      overlay-class="modal location-overlay"
      box-class="location-modal"
      placement="bottom"
      max-width="100%"
      @update:model-value="showLocationSelector = $event"
    >
        <view class="location-body">
          <view class="location-search">
            <input 
              type="text" 
              v-model="locationSearch" 
              placeholder="搜索地址" 
              class="search-input"
            />
          </view>
          <view class="location-picker">
            <view class="picker-row">
              <!-- H5 保留原生 select；App 没有浏览器 select，改 uni picker(selector) 回填同一字段 -->
              <select v-if="!isApp" v-model="selectedProvince" @change="onProvinceChange" class="location-select">
                <option value="">请选择省份</option>
                <option v-for="p in provinces" :key="p.code" :value="p.code">{{ p.name }}</option>
              </select>
              <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(provinces, '请选择省份')" :value="pickerIndex(provinces, selectedProvince)" @change="onProvincePick">
                <view class="location-select app-picker-value" :class="{ placeholder: !selectedProvince }">{{ nameByCode(provinces, selectedProvince, '请选择省份') }}</view>
              </picker>
            </view>
            <view class="picker-row">
              <select v-if="!isApp" v-model="selectedCity" @change="onCityChange" class="location-select">
                <option value="">请选择城市</option>
                <option v-for="c in cities" :key="c.code" :value="c.code">{{ c.name }}</option>
              </select>
              <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(cities, '请选择城市')" :value="pickerIndex(cities, selectedCity)" @change="onCityPick">
                <view class="location-select app-picker-value" :class="{ placeholder: !selectedCity }">{{ nameByCode(cities, selectedCity, '请选择城市') }}</view>
              </picker>
            </view>
            <view class="picker-row">
              <select v-if="!isApp" v-model="selectedDistrict" @change="onDistrictChange" class="location-select">
                <option value="">请选择区县</option>
                <option v-for="d in districts" :key="d.code" :value="d.code">{{ d.name }}</option>
              </select>
              <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(districts, '请选择区县')" :value="pickerIndex(districts, selectedDistrict)" @change="onDistrictPick">
                <view class="location-select app-picker-value" :class="{ placeholder: !selectedDistrict }">{{ nameByCode(districts, selectedDistrict, '请选择区县') }}</view>
              </picker>
            </view>
            <view class="picker-row">
              <select v-if="!isApp" v-model="selectedTown" @change="onTownChange" class="location-select">
                <option value="">请选择乡镇</option>
                <option v-for="t in towns" :key="t.code" :value="t.code">{{ t.name }}</option>
              </select>
              <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(towns, '请选择乡镇')" :value="pickerIndex(towns, selectedTown)" @change="onTownPick">
                <view class="location-select app-picker-value" :class="{ placeholder: !selectedTown }">{{ nameByCode(towns, selectedTown, '请选择乡镇') }}</view>
              </picker>
            </view>
            <view class="picker-row">
              <input v-model="selectedStreet" class="location-select" placeholder="请输入街道（可自定义）" />
            </view>
          </view>
          <view class="current-location" role="button" @click="useCurrentLocation">
            <AppIcon class="location-icon" name="map-pin" :size="18" />
            <text>使用当前位置</text>
          </view>
        </view>

      <template #footer>
        <button class="modal-btn cancel" @click="showLocationSelector = false">取消</button>
        <button class="modal-btn confirm" @click="sendLocation">发送位置</button>
      </template>
    </CenterModal>

    <GiftList 
      :visible="showGiftPanel" 
      :user-balance="userBalance"
      :receiver-id="userInfo.userId"
      @close="showGiftPanel = false"
      @send="handleSendGift"
    />
    
    <view v-if="giftEffect" class="gift-effect-overlay" @click="giftEffect = null">
      <view class="gift-effect-content">
        <view class="effect-rays"></view>
        <view class="effect-icon">
          <video v-if="giftEffect.animation && isVideoUrl(giftEffect.animation)" :src="giftEffect.animation" class="effect-video" autoplay loop muted playsinline></video>
          <image v-else-if="giftEffect.animation" class="gift-effect-img" mode="aspectFit" style="width:160px;height:160px;" :src="giftEffect.animation" />
          <image v-else-if="giftEffect.icon" class="gift-effect-img" mode="aspectFit" style="width:160px;height:160px;" :src="giftEffect.icon" />
          <AppIcon v-else name="crown" :size="64" style="color: #ffd700" />
        </view>
        <view class="effect-title">豪华礼物</view>
        <view class="effect-name">{{ giftEffect.name }}</view>
        <view class="effect-count">x{{ giftEffect.count }}</view>
        <view class="effect-particles">
          <AppIcon v-for="i in 16" :key="i" class="particle" name="sparkles" :size="18" :style="{ left: (5 + i * 6) + '%', animationDelay: (i * 0.08) + 's' }" />
        </view>
      </view>
    </view>
    
    <RedPacketPanel 
      :visible="showRedPacketPanel" 
      :user-balance="userBalance"
      :receiver-id="userInfo.userId"
      @close="showRedPacketPanel = false"
      @send="handleSendRedPacket"
    />

    <ReportModal
      :visible="showReport"
      :target-type="reportTarget.type"
      :target-id="reportTarget.id"
      @close="showReport = false"
      @submitted="onReported"
    />
    
    <CenterModal
      :model-value="showForwardPanel"
      title="转发给好友"
      :teleport="false"
      overlay-class="modal"
      box-class="forward-modal"
      max-width="400px"
      @update:model-value="showForwardPanel = $event"
    >
        <view class="forward-body">
          <view class="forward-search">
            <input 
              type="text" 
              v-model="forwardSearch" 
              placeholder="搜索好友" 
              class="search-input"
            />
          </view>
          <view class="forward-list">
            <view 
              v-for="friend in forwardFriends" 
              :key="friend.id" 
              class="forward-item"
              role="button"
              @click="confirmForward(friend)"
            >
              <SafeImage :src="friend.avatar" class="forward-avatar" :fallback="friend.nickName" mode="aspectFill" />
              <view class="forward-info">
                <text class="forward-name">{{ friend.nickName }}</text>
                <text class="forward-status" v-if="friend.isOnline">在线</text>
                <text class="forward-status offline" v-else>离线</text>
              </view>
            </view>
          </view>
        </view>
    </CenterModal>

    <CenterModal
      :model-value="confirmDialog.show"
      :teleport="false"
      :show-header="false"
      overlay-class="modal"
      box-class="confirm-dialog"
      max-width="300px"
      @update:model-value="!$event && confirmDialog.onCancel()"
    >
      <view class="confirm-dialog-body">{{ confirmDialog.message }}</view>
      <view class="confirm-dialog-actions">
        <button class="cancel-btn" @click="confirmDialog.onCancel">取消</button>
        <button class="confirm-btn" @click="confirmDialog.onConfirm">确定</button>
      </view>
    </CenterModal>
  </view>
</template>

<script setup>
import { streetData } from '../data/china-streets'
import { ref, reactive, nextTick, onMounted, onUnmounted, computed, watch } from 'vue';
import { useRouter, useRoute } from '@/common/route';
import { useUserStore } from '../store/user-info';
import { useChatStore } from '../store/chat';
import chatService from '../services/chatService'
import gamesService from '../services/gamesService'
import { chooseImages, chooseVideo } from '../services/mediaPicker'
import audioRecorder from '../services/audioRecorder';
import { isApp } from '../common/platform';
import giftService from '../services/giftService';
import { newIdempotencyKey } from '../common/common';
import { uploadFile } from '../services/uploadService';
import socketService from '../services/socketService';
import { formatClock } from '../common/time';
import authService from '../services/authService';
import virtualUserService from '../services/virtualUserService';
import GiftList from '../components/gift-list/gift-list.vue';
import RedPacketPanel from '../components/RedPacketPanel.vue';
import { upgradeViaP2P, checkPeerOnline } from '../services/p2pFetchService';
import ReportModal from '../components/report-modal/report-modal.vue';
import { toast } from '../composables/useToast';
import { DEFAULT_AVATAR, STORAGE_KEYS } from '../common/constants';
import { provinceList, cityData as chinaCityData } from '../data/china-regions';
import { applyRevokedState, isRevokedMessage, isChatMessageExpired } from '../utils/chatMessage';
import { shouldShowTimeDivider, formatDateDivider } from '../utils/chatTimeline';
import { clampPopoverPosition } from '../utils/popover';
import {
  MAX_RECORD_SECONDS,
  formatClockDuration,
  formatVideoDuration,
  resolveDeadlineDelay
} from '../utils/mediaTime';
import SafeImage from '../components/SafeImage.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '../components/AppIcon.vue'
// 图片/视频发送选项（原图 / 阅后即焚 / 付费查看）与阅后即焚安全查看器
import MediaSendOptions from '../components/MediaSendOptions.vue'
import BurnMediaViewer from '../components/BurnMediaViewer.vue'

const router = useRouter();
const route = useRoute();
const userStore = useUserStore();
const chatStore = useChatStore();
const avatarFrameStyle = ref({});

const confirmDialog = reactive({ show: false, message: '', onConfirm: () => {}, onCancel: () => {} })
const showConfirm = (message) => {
  return new Promise((resolve) => {
    confirmDialog.show = true
    confirmDialog.message = message
    confirmDialog.onConfirm = () => { confirmDialog.show = false; resolve(true) }
    confirmDialog.onCancel = () => { confirmDialog.show = false; resolve(false) }
  })
}

const loadVipItems = () => {
  try {
    const savedFrame = localStorage.getItem('selectedAvatarFrame');
    if (savedFrame) {
      const frame = JSON.parse(savedFrame);
      avatarFrameStyle.value = frame.style || {};
    }
  } catch (e) { console.warn('加载装扮信息失败:', e) }
};

const userInfo = ref({
 userId: 0,
 nickName: '',
 avatar: DEFAULT_AVATAR,
 isOnline: false
});
const myInfo = ref({
  userId: 0,
  nickName: '',
  avatar: DEFAULT_AVATAR,
});
// 阅后即焚水印：系统级截屏拦不住，靠水印做事后溯源（谁的设备看了谁的内容）
const burnWatermark = computed(() => {
  const uid = Number(myInfo.value.userId) || 0;
  const nick = String(myInfo.value.nickName || '').trim();
  if (nick && uid) return `${nick} ${uid}`;
  return uid ? String(uid) : '阅后即焚';
});
const loadingMessages = ref(false);
const messages = ref([]);
const text = ref('');
const isVoice = ref(false);
const isRecording = ref(false);
const recordDuration = ref('');
const showEmoji = ref(false);
const showAdd = ref(false);
// 「+」面板遮罩的下边界：让出底部输入栏，保持「+」按钮可点击收起面板
const addPanelBottom = ref(0);
// 「+」面板点击外部关闭的判定：遮罩只覆盖输入栏以上区域，画布外、底部输入栏等
// 遮罩未覆盖的地方点击时也要收起面板；点「+」按钮本身交给 toggleAdd 处理
let addPanelOutsideHandler = null
const bindAddPanelOutside = () => {
  if (typeof document === 'undefined' || addPanelOutsideHandler) return
  addPanelOutsideHandler = (e) => {
    const target = e.target
    if (target && target.closest && (target.closest('.add-panel') || target.closest('.add-btn'))) return
    showAdd.value = false
  }
  document.addEventListener('click', addPanelOutsideHandler, true)
}
const unbindAddPanelOutside = () => {
  if (typeof document === 'undefined' || !addPanelOutsideHandler) return
  document.removeEventListener('click', addPanelOutsideHandler, true)
  addPanelOutsideHandler = null
}
// 「+」功能面板打开时锁定页面滚动，关闭时恢复，避免遮罩下滑动背后会话列表
watch(showAdd, (v) => {
  if (typeof document === 'undefined') return
  if (v) {
    document.body.style.overflow = 'hidden'
    bindAddPanelOutside()
    nextTick(() => {
      const bar = document.querySelector('.bottom-bar')
      if (bar) addPanelBottom.value = bar.offsetHeight
    })
  } else {
    document.body.style.overflow = ''
    unbindAddPanelOutside()
  }
});
const callRates = ref({ voicePrice: 0, videoPrice: 0 })
const loadCallRates = () => {
  const saved = localStorage.getItem('callSettings')
  if (saved) {
    const s = JSON.parse(saved)
    // 开关（voice/video）控制是否收费：关闭时单价为 0（免费通话），开启时按设置的单价计费
    callRates.value = {
      voicePrice: s.voice ? (s.voicePrice || 0) : 0,
      videoPrice: s.video ? (s.videoPrice || 0) : 0
    }
  }
}
const showMoreMenu = ref(false);
const showMessageContextMenu = ref(false);
const showImagePreview = ref(false);
const showVideoPreview = ref(false);
const showLocationSelector = ref(false);
const showGiftPanel = ref(false);
const showRedPacketPanel = ref(false);
// 媒体发送选项面板：选中图片/视频后先确认发送方式，再走上传
const showMediaOptions = ref(false);
const pendingMedia = ref(null);
// 语音/视频通话确认弹层：先展示单价与余额，避免误触直接发起计费通话
const callConfirm = ref({ visible: false, type: 'audio' });
const callTypeText = computed(() => (callConfirm.value.type === 'video' ? '视频通话' : '语音通话'));
const callPrice = computed(() => {
  const price = callConfirm.value.type === 'video' ? callRates.value.videoPrice : callRates.value.voicePrice;
  return Number(price) || 0;
});
const openCallConfirm = (type) => {
  callConfirm.value = { visible: true, type };
  showAdd.value = false;
};
const closeCallConfirm = () => {
  callConfirm.value = { visible: false, type: callConfirm.value.type };
};
const confirmCall = () => {
  const type = callConfirm.value.type === 'video' ? 'video' : 'audio';
  closeCallConfirm();
  goCall(type);
};
// 阅后即焚安全查看器（防截屏/防录屏 + 一次即焚）
const showBurnViewer = ref(false);
const burnMedia = ref({ url: '', type: 'image', messageId: 0 });
const showReport = ref(false);
// 举报目标：1=用户（会话级入口）、4=聊天消息（气泡右键入口，举报后冻结该消息的自动撤回/销毁）
const reportTarget = ref({ type: 1, id: 0 });
const showForwardPanel = ref(false);
const previewImageUrl = ref('');
const previewVideoUrl = ref('');
const selectedMessage = ref(null);
const contextMenuStyle = ref({});
// 右键菜单 DOM：用于量真实宽高后钳制坐标，避免贴边被裁
const contextMenuRef = ref(null);
const forwardSearch = ref('');
const forwardFriends = ref([]);
const typing = ref(false);
const playingAudioId = ref(null);
let audioPlayer = null;
const stopAudio = () => {
  if (audioPlayer) {
    try {
      // App 端是 uni.InnerAudioContext（有 stop/destroy），H5 是 HTMLAudioElement（只有 pause）
      if (typeof audioPlayer.stop === 'function') audioPlayer.stop();
      else audioPlayer.pause();
    } catch (e) { /* ignore */ }
    try {
      if (typeof audioPlayer.destroy === 'function') audioPlayer.destroy();
    } catch (e) { /* ignore */ }
    audioPlayer = null;
  }
  // 播完/点停止后必须复位，否则气泡图标停在播放态（模板 waveform 依赖它）
  playingAudioId.value = null;
};
const messagesRef = ref(null);
const activeEmojiTab = ref(0);
const emojiTabs = ['smile', 'party', 'flame', 'heart-filled'];
const emojiGroups = [
 ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😣', '😥', '😓', '🤗', '😍', '🥳', '😎', '🤩', '🥳', '😇', '🤠', '🥸', '🤡', '🥶', '🥵', '🤢', '🤮', '🤧', '😷', '🤒', '🤕'],
 ['🎉', '🎊', '✨', '🌟', '💫', '⚡', '🔥', '💯', '💪', '👏', '🙌', '👋', '🤝', '👍', '👎', '👊', '✊', '🤛', '🤜', '🤞', '🤟', '🤘', '👌', '👈', '👉', '👆', '👇', '☝️', '✋', '🤚', '🖐️', '🖖', '👋', '🤙', '💪', '🦾', '🦿', '🦵', '🦶', '👀', '👁️', '👂', '👃', '👄', '👅', '💋', '🤩', '🥰', '😘', '😗'],
 ['💯', '🔢', '🔤', '🔡', '🔠', '📝', '✏️', '✒️', '🖊️', '🖋️', '📄', '📃', '📑', '📜', '📝', '🔖', '🏷️', '💰', '💴', '💵', '💶', '💷', '💸', '🪙', '🧾', '📦', '📮', '📪', '📫', '📬', '📭', '📨', '📩', '📧', '📨', '💌', '✉️', '📩', '📨', '📧', '💼', '👜', '👝', '🎒', '💼', '🧳', '👝', '🎒', '📁', '📂', '📋'],
 ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '💌', '❤️‍🔥', '❤️‍🩹', '💋', '👩❤️👨', '👨❤️👨', '👩❤️👩', '💏', '💑', '👪', '👨👩👧', '👨👩👧👦', '👨👩👦👦', '👩👩👧👦', '👨👨👧👧', '👨👩👧👧', '👩👩👧', '👨👨👧', '👨👨👦', '👩👩👦', '👨👧👦', '👩👧👦']
];
const currentEmojis = computed(() => emojiGroups[activeEmojiTab.value]);
const userBalance = computed(() => userStore.balance);
const locationSearch = ref('');
const selectedProvince = ref('');
const selectedCity = ref('');
const selectedDistrict = ref('');
const selectedTown = ref('');
const selectedStreet = ref(''); // 街道为用户自由输入文本
const provinces = ref(provinceList);
const cities = ref([]);
const districts = ref([]);
const towns = ref([]);
const streets = ref([]);
const cityData = chinaCityData;
let recordTimer = null;
let typingTimer = null;
let mediaRecorder = null;
let recordedChunks = [];
// 按住录音的按压状态：App 端 startRecord 要等权限/录音器回调，
// 用户可能在等待期间就松手了，用它判定这次按压是否还该继续
let recordPressActive = false;

// 时间自动撤回 / 已读自动销毁均由服务端下发（expireAt / destroyAt），
// 本机只做展示倒计时；原先读 localStorage 的本地实现已移除。

// 时间自动撤回：撤回期限由服务端写进消息（expireAt），这里只为「正停留在会话里」的双方补实时视觉。
// 刷新 / 重进会话由 loadMessages 按服务端 isRevoked + expireAt 重新判定，本地定时器不是事实来源。
const expireTimers = new Map();

const clearExpireTimers = () => {
  expireTimers.forEach((timer) => clearTimeout(timer));
  expireTimers.clear();
};

const scheduleExpireAt = (message, expireAtSec) => {
  if (!message || !message.id) return;
  const delay = resolveDeadlineDelay(expireAtSec);
  if (delay === null || message.type === 'system') return;
  const key = String(message.id);
  if (expireTimers.has(key)) clearTimeout(expireTimers.get(key));
  const apply = () => {
    expireTimers.delete(key);
    const index = messages.value.findIndex((m) => m.id === message.id);
    if (index > -1 && messages.value[index].type !== 'system') {
      messages.value[index] = applyRevokedState(messages.value[index]);
    }
  };
  if (delay <= 0) { apply(); return; }
  expireTimers.set(key, setTimeout(apply, delay));
};

// 已读自动销毁：读取方 markAsRead 时服务端写入 destroy_at，双方按它移除气泡。
// 本地定时器只负责「停留中的会话」即时消失，刷新/重进由服务端过滤保证。
const destroyTimers = new Map();

const clearDestroyTimers = () => {
  destroyTimers.forEach((timer) => clearTimeout(timer));
  destroyTimers.clear();
};

const scheduleDestroyAt = (message, destroyAtSec) => {
  if (!message || !message.id) return;
  const delay = resolveDeadlineDelay(destroyAtSec);
  if (delay === null) return;
  const key = String(message.id);
  if (destroyTimers.has(key)) clearTimeout(destroyTimers.get(key));
  const apply = () => {
    destroyTimers.delete(key);
    const index = messages.value.findIndex((m) => m.id === message.id);
    if (index > -1) messages.value.splice(index, 1);
  };
  if (delay <= 0) { apply(); return; }
  destroyTimers.set(key, setTimeout(apply, delay));
};
const formatTime = (timestamp) => formatClock(timestamp);
// 时间分隔与日期标签的判定逻辑在 utils/chatTimeline（含跨零点边界），页面只负责传参
const shouldShowTime = (index) =>
  shouldShowTimeDivider(messages.value[index - 1], messages.value[index]);
const currentDateText = computed(() =>
  formatDateDivider(messages.value[0] ? messages.value[0].createTime : 0));
// 首条消息的时间与日期分隔条同行显示，避免下面再单独占一行
const firstMessageTime = computed(() => {
 if (messages.value.length === 0)
 return '';
 return formatTime(messages.value[0].createTime);
});
const showDateDivider = computed(() => messages.value.length > 0);
const scrollToBottom = () => {
 nextTick(() => {
 if (messagesRef.value) {
 messagesRef.value.scrollTop = messagesRef.value.scrollHeight;
 }
 });
};
const goBack = () => {
 router.back();
};
const goUserProfile = () => {
 showMoreMenu.value = false;
 router.push(`/user/${userInfo.value.userId}`);
};
const blockUser = async () => {
  showMoreMenu.value = false;
  const targetId = Number(userInfo.value.userId);
  if (!targetId) return;
  if (!(await showConfirm(`确定要拉黑 ${userInfo.value.nickName} 吗？`))) return;
  try {
    await authService.blockUser(targetId);
    toast.success('已拉黑该用户');
    router.back();
  } catch (error) {
    toast.error(error.message || '拉黑失败');
  }
};
const openReport = () => {
  showMoreMenu.value = false;
  reportTarget.value = { type: 1, id: userInfo.value.userId };
  showReport.value = true;
};
const openReportMessage = (msg) => {
  if (!msg || msg.isOwn) return;
  showMessageContextMenu.value = false;
  reportTarget.value = { type: 4, id: msg.id };
  showReport.value = true;
};
const onReported = () => {
 showReport.value = false;
 toast.success('举报已提交，我们会尽快处理');
};
const toggleVoice = () => {
 isVoice.value = !isVoice.value;
 showEmoji.value = false;
 showAdd.value = false;
};
const toggleEmoji = () => {
 showEmoji.value = !showEmoji.value;
 showAdd.value = false;
};
const toggleAdd = () => {
  showAdd.value = !showAdd.value;
  showEmoji.value = false;
  if (showAdd.value) loadCallRates()
};
const selectEmoji = (emoji) => {
 text.value += emoji;
};
const handleInput = () => {
 if (typingTimer)
 clearTimeout(typingTimer);
 socketService.sendTyping(userInfo.value.userId);
 typingTimer = setTimeout(() => {
 socketService.sendTyping(userInfo.value.userId);
 }, 1000);
};
const sendText = async () => {
 if (!text.value.trim())
 return;
 const msgId = Date.now();
 const newMessage = {
 id: msgId,
 isOwn: true,
 type: 'text',
 content: text.value,
 showTime: messages.value.length === 0 ||
 (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
 status: 'sending',
 createTime: Date.now()
 };
 messages.value.push(newMessage);
 text.value = '';
 scrollToBottom();
 try {
 const sent = await chatService.sendMessage(userInfo.value.userId, newMessage.content, 0);
 const index = messages.value.findIndex(m => m.id === msgId);
 if (index > -1) {
 messages.value[index].status = 'sent';
 // 回填服务端真实消息 ID：本地用的 Date.now() 假 ID 无法用于撤回等按 ID 的操作
 if (sent && sent.data && sent.data.messageId) messages.value[index].id = sent.data.messageId;
 }
 const serverId = sent && sent.data ? sent.data.messageId : null;
 setTimeout(() => {
 const idx = messages.value.findIndex(m => m.id === msgId || (serverId && m.id === serverId));
 if (idx > -1) {
 // 不再本地伪造「已读」，改由对方的 message:read 回执驱动
 // 时间自动撤回以服务端返回的 expireAt 为准（服务端已在消息上写好到期时间）
 scheduleExpireAt(messages.value[idx], sent && sent.data ? sent.data.expireAt : 0);
 }
 }, 1000);
 }
 catch (error) {
 const index = messages.value.findIndex(m => m.id === msgId);
 if (index > -1) {
 messages.value[index].status = 'failed';
 }
 }
};
const startRecord = async () => {
 if (isRecording.value) return;
 recordPressActive = true;
 if (isApp) {
  // App 端没有 navigator.mediaDevices / MediaRecorder，走 audioRecorder 的 uni 原生录音器
  const res = await audioRecorder.startRecord();
  if (!res.supported) { toast.error('当前环境不支持录音'); return; }
  if (!res.started) {
   if (res.busy) toast.info('正在录音，请稍候');
   else if (res.message) toast.error(res.message);
   return;
  }
  if (!recordPressActive) {
   // 用户已松手（权限弹窗耗时），这次录音直接丢弃，避免录出一条没人要的语音
   audioRecorder.cancelRecord();
   return;
  }
  isRecording.value = true;
  recordDuration.value = formatClockDuration(0);
  let seconds = 0;
  recordTimer = setInterval(() => {
   seconds++;
   if (seconds >= MAX_RECORD_SECONDS) { endRecord(); return; }
   recordDuration.value = formatClockDuration(seconds);
  }, 1000);
  return;
}
 if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
 toast.error('当前环境不支持录音');
 return;
 }
 try {
 const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
 recordedChunks = [];
 mediaRecorder = new MediaRecorder(stream);
 mediaRecorder.ondataavailable = (e) => {
 if (e.data && e.data.size > 0) recordedChunks.push(e.data);
 };
 mediaRecorder.start();
 isRecording.value = true;
 recordDuration.value = formatClockDuration(0);
 let seconds = 0;
 recordTimer = setInterval(() => {
  seconds++;
  if (seconds >= MAX_RECORD_SECONDS) { endRecord(); return; }
  recordDuration.value = formatClockDuration(seconds);
 }, 1000);
 } catch (error) {
 console.warn('[ChatRoom] 录音启动失败:', error);
 toast.error('无法访问麦克风，请检查权限');
 isRecording.value = false;
 }
};
const endRecord = () => {
 recordPressActive = false;
 if (recordTimer) {
 clearInterval(recordTimer);
 recordTimer = null;
 }
 if (!isRecording.value) return;
 if (isApp) {
  // 原生录音 stop 是异步回调：拿到临时文件后直接喂 sendAudio，uploadService 的
  // App 分支取 file.path，不需要 blob/File 转换
  isRecording.value = false;
  recordDuration.value = '';
  audioRecorder.stopRecord().then((file) => {
   if (file) sendAudio(file.duration, file);
  }).catch(() => { /* stopRecord 内部已兜底 resolve null，这里不再上抛 */ });
  return;
 }
 if (!mediaRecorder) return;
 const duration = Math.max(1, Math.floor(parseInt(recordDuration.value.split(':')[0]) * 60 + parseInt(recordDuration.value.split(':')[1])) || 0);
 const recorder = mediaRecorder;
 const stream = recorder.stream;
 mediaRecorder = null;
 isRecording.value = false;
 recordDuration.value = '';
 recorder.onstop = async () => {
 stream.getTracks().forEach(t => t.stop());
 if (!recordedChunks.length) return;
 const blob = new Blob(recordedChunks, { type: recorder.mimeType || 'audio/webm' });
 recordedChunks = [];
 const file = new File([blob], `voice_${Date.now()}.webm`, { type: blob.type });
 await sendAudio(duration, file);
 };
 recorder.stop();
};
const sendAudio = async (duration, file) => {
 const msgId = Date.now();
 const newMessage = {
 id: msgId,
 isOwn: true,
 type: 'audio',
 content: '',
 duration,
 showTime: messages.value.length === 0 ||
 (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
 status: 'sending',
 createTime: Date.now(),
 // 保留原文件引用：发送失败后 retrySend 可直接重传
 file
 };
 messages.value.push(newMessage);
 scrollToBottom();
 try {
 let mediaUrl = '';
 if (file) {
 const result = await uploadFile(file, 'audio');
 mediaUrl = result.data.url;
 newMessage.content = mediaUrl;
 }
 // 后端 sendMessage 要求 content 非空，语音用占位文本承载，音频地址放 mediaUrl
 await chatService.sendMessage(userInfo.value.userId, '[语音]', 1, mediaUrl, duration);
 const index = messages.value.findIndex(m => m.id === msgId);
 if (index > -1) {
 messages.value[index].status = 'sent';
 }
 // 已读态由服务端 message:read 事件驱动（见 socketHandlers['message:read']），
 // 不能在发送 1 秒后本地伪造 read，否则对方没听也显示「已读」。
 }
 catch (error) {
 const index = messages.value.findIndex(m => m.id === msgId);
 if (index > -1) {
 messages.value[index].status = 'failed';
 }
 }
};
const toggleAudio = (msg) => {
  if (!msg.mediaUrl) {
    toast.error('语音文件不可用');
    return;
  }
  if (playingAudioId.value === msg.id) {
    stopAudio();
    return;
  }
  stopAudio();
  // App 端没有 Audio 构造器：远端语音地址用 uni.createInnerAudioContext 播放，
  // H5 保持原来的 new Audio，行为不变
  if (isApp) {
    if (typeof uni === 'undefined' || typeof uni.createInnerAudioContext !== 'function') {
      toast.error('语音播放失败');
      return;
    }
    playingAudioId.value = msg.id;
    const player = uni.createInnerAudioContext();
    audioPlayer = player;
    player.src = msg.mediaUrl;
    player.onEnded(() => { if (audioPlayer === player) stopAudio(); });
    player.onError(() => {
      if (audioPlayer !== player) return;
      stopAudio();
      toast.error('语音播放失败');
    });
    try {
      player.play();
    } catch (e) {
      stopAudio();
      toast.error('语音播放失败');
    }
    return;
  }
  audioPlayer = new Audio(msg.mediaUrl);
  playingAudioId.value = msg.id;
  audioPlayer.onended = () => stopAudio();
  audioPlayer.onerror = () => {
    stopAudio();
    toast.error('语音播放失败');
  };
  audioPlayer.play().catch(() => {
    stopAudio();
    toast.error('语音播放失败');
  });
};

// ==================== 媒体发送：选项面板 / 上传进度 / 阅后即焚 / 付费查看 ====================
// 关闭「原图」时的压缩上限（长边像素）与 JPEG 质量
const IMAGE_MAX_EDGE = 1600
const IMAGE_COMPRESS_QUALITY = 0.8

const getFileExt = (file) => {
  const name = String((file && (file.name || file.path)) || '')
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.substring(idx + 1).toLowerCase() : ''
}

// 读取图片真实宽高：App 端用 uni.getImageInfo（本地临时路径也能读），H5 用离屏 Image
const readImageMeta = (url) => new Promise((resolve) => {
  const fallback = () => resolve({ width: 0, height: 0 })
  if (!url) return fallback()
  try {
    if (isApp && typeof uni !== 'undefined' && typeof uni.getImageInfo === 'function') {
      uni.getImageInfo({
        src: url,
        success: (res) => resolve({ width: Number(res.width) || 0, height: Number(res.height) || 0 }),
        fail: fallback
      })
      return
    }
    if (typeof Image === 'undefined') return fallback()
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 })
    img.onerror = fallback
    img.src = url
  } catch (e) { fallback() }
})

// 非原图上传时压缩（仅 H5 的 File 可处理；GIF 压缩会丢动画，直接跳过）
// 任何一步失败都回退原图，绝不因为压缩失败而阻断发送。
const compressImageFile = (file) => new Promise((resolve) => {
  const fallback = () => resolve(file)
  if (isApp || typeof FileReader === 'undefined' || typeof document === 'undefined') return fallback()
  if (!/^image\//.test(String(file.type || ''))) return fallback()
  if (getFileExt(file) === 'gif') return fallback()
  try {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const w = img.naturalWidth || 0
        const h = img.naturalHeight || 0
        if (!w || !h) return fallback()
        const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(w, h))
        // 尺寸本来就在上限内且体积不大，压缩没有意义
        if (scale >= 1 && (Number(file.size) || 0) <= 1024 * 1024) return fallback()
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(w * scale)
        canvas.height = Math.round(h * scale)
        const ctx = canvas.getContext && canvas.getContext('2d')
        if (!ctx) return fallback()
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        canvas.toBlob((blob) => {
          // 压缩后反而更大就继续用原图
          if (!blob || blob.size >= (Number(file.size) || 0)) return fallback()
          const name = String(file.name || 'image').replace(/\.[^.]+$/, '') + '.jpg'
          resolve(new File([blob], name, { type: 'image/jpeg' }))
        }, 'image/jpeg', IMAGE_COMPRESS_QUALITY)
      }
      img.onerror = fallback
      img.src = reader.result
    }
    reader.onerror = fallback
    reader.readAsDataURL(file)
  } catch (e) { fallback() }
})

// 统一选文件：App 走 mediaPicker（uni.chooseImage/chooseVideo），H5 走 <input type=file>。
// 用户取消或失败返回 null；不再强制 capture=environment，否则移动端只能拍照、选不了相册原图。
const pickFile = (kind) => {
  if (isApp) {
    showAdd.value = false
    return (async () => {
      try {
        if (kind === 'image') {
          const picked = await chooseImages(1)
          const file = picked && picked.files && picked.files[0]
          return file ? { file, previewUrl: file.path || '' } : null
        }
        const picked = await chooseVideo()
        const file = picked && picked.file
        return file ? { file, previewUrl: file.path || '' } : null
      } catch (error) {
        toast.error(error.message || '选择文件失败')
        return null
      }
    })()
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = kind === 'image' ? 'image/*' : 'video/*'
    input.onchange = (e) => {
      const file = e.target.files && e.target.files[0]
      if (!file) { resolve(null); return }
      const url = URL.createObjectURL(file)
      objectUrls.add(url)
      resolve({ file, previewUrl: url })
    }
    input.click()
    showAdd.value = false
  })
}

// 「图片 / 视频」入口也先弹选项面板（面板里再选文件）：
// 若直接弹系统文件选择器，用户不选文件就看不到「阅后即焚 / 付费查看」，等于没有入口。
const openMediaPicker = (type) => {
  showAdd.value = false
  pendingMedia.value = {
    type,
    file: null,
    previewUrl: '',
    fileName: '',
    fileSize: 0,
    width: 0,
    height: 0,
    durationSec: 0,
    ratio: null
  }
  showMediaOptions.value = true
}

const selectImage = () => openMediaPicker('image')

// 面板内触发选文件
const onMediaPick = async (type) => {
  const picked = await pickFile(type)
  if (!picked) return
  const current = pendingMedia.value
  // 重新选择时旧的本地预览要释放，避免 blob URL 堆积
  if (current && current.previewUrl && !isApp) revokeObjectUrl(current.previewUrl)

  let durationSec = Math.round(Number(picked.file.duration) || 0)
  let ratio = null
  let width = 0
  let height = 0
  if (type === 'image') {
    const meta = await readImageMeta(picked.previewUrl)
    width = meta.width
    height = meta.height
  } else if (!isApp) {
    const meta = await readVideoMeta(picked.file)
    if (meta.duration) durationSec = meta.duration
    ratio = meta.ratio
  }
  pendingMedia.value = {
    type,
    file: picked.file,
    previewUrl: picked.previewUrl,
    fileName: picked.file.name || (type === 'image' ? '图片' : '视频'),
    fileSize: Number(picked.file.size) || 0,
    width,
    height,
    durationSec,
    ratio
  }
}

const onMediaOptionsCancel = () => {
  showMediaOptions.value = false
  const pending = pendingMedia.value
  pendingMedia.value = null
  // 放弃发送：H5 的 blob 预览 URL 要释放，App 的临时路径由系统回收
  if (pending && !isApp) revokeObjectUrl(pending.previewUrl)
}

const onMediaOptionsConfirm = async (options) => {
  const pending = pendingMedia.value
  // 可能还没选文件（组件内已提示，这里再兜一次，避免发出空消息）
  if (!pending || !pending.file) {
    toast.error('请先选择图片或视频')
    return
  }
  showMediaOptions.value = false
  pendingMedia.value = null
  await sendMediaMessage(pending, options)
}

/**
 * 统一图片/视频发送：本地预览 → 上传（进度条）→ 发消息（带阅后即焚/付费查看扩展参数）。
 * 失败时保留本地预览与 msg.file：气泡显示「发送失败」，点它可原文件重传。
 */
const sendMediaMessage = async (pending, options) => {
  const kind = pending.type
  const msgId = Date.now()
  const durationSec = Math.max(0, Math.round(Number(pending.durationSec) || 0))
  const indexOfMsg = () => messages.value.findIndex(m => m.id === msgId)
  const patchMsg = (patch) => {
    const idx = indexOfMsg()
    if (idx > -1) messages.value[idx] = Object.assign({}, messages.value[idx], patch)
  }

  messages.value.push({
    id: msgId,
    isOwn: true,
    type: kind,
    // 先用本地预览占位（App 是临时路径，H5 是 blob URL）
    content: pending.previewUrl,
    thumbnail: kind === 'video' ? pending.previewUrl : '',
    duration: kind === 'video' ? formatVideoDuration(durationSec) : '',
    videoRatio: kind === 'video' ? (pending.ratio || undefined) : undefined,
    showTime: messages.value.length === 0 ||
      (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
    status: 'sending',
    progress: 0,
    createTime: Date.now(),
    burnAfterRead: !!options.burnAfterRead,
    payPrice: Number(options.payPrice) || 0,
    locked: false,
    fileSize: Number(pending.fileSize) || 0,
    // 保留原文件引用：发送失败后 retrySend 可直接重传
    file: pending.file
  })
  scrollToBottom()

  try {
    let target = pending.file
    // 只有显式关掉「原图」才压缩；视频无法客户端压缩，始终传原视频
    if (kind === 'image' && options.original === false) {
      target = await compressImageFile(pending.file)
    }
    const result = await uploadFile(target, kind, (p) => patchMsg({ progress: p }))
    const realUrl = result && result.data ? result.data.url : ''
    if (!realUrl) throw new Error('上传失败，未返回文件地址')
    patchMsg({ progress: 100, content: realUrl, thumbnail: kind === 'video' ? realUrl : '' })
    // 上传成功，本地预览 URL 不再需要
    if (!isApp) revokeObjectUrl(pending.previewUrl)

    const sent = await chatService.sendMessage(
      userInfo.value.userId,
      realUrl,
      kind === 'image' ? 2 : 3,
      realUrl,
      kind === 'video' ? (durationSec || undefined) : undefined,
      {
        burnAfterRead: options.burnAfterRead,
        payPrice: options.payPrice,
        fileSize: Number(target.size) || Number(pending.fileSize) || 0,
        mediaMeta: {
          w: pending.width || 0,
          h: pending.height || 0,
          ext: getFileExt(target),
          original: options.original === false ? 0 : 1
        }
      }
    )
    patchMsg({ status: 'sent', progress: 100 })
    // 回填服务端真实消息 ID：本地 Date.now() 假 ID 无法用于撤回/付费解锁
    const idx = indexOfMsg()
    if (idx > -1 && sent && sent.data && sent.data.messageId) {
      messages.value[idx].id = sent.data.messageId
    }
    if (Number(options.payPrice) > 0) toast.success(`已发送，对方支付 ${options.payPrice} 金币后可查看`)
    else if (options.burnAfterRead) toast.success('已发送，对方仅可查看 1 次')
  } catch (error) {
    patchMsg({ status: 'failed', progress: 0 })
    toast.error((error && error.message) || '发送失败')
  }
}
// H5 读取视频真实时长与宽高比：离屏原生 video 读 metadata，超时/失败返回 0/null
const readVideoMeta = (file) => new Promise((resolve) => {
  try {
    const v = document.createElement('video');
    v.preload = 'metadata';
    const url = URL.createObjectURL(file);
    let settled = false;
    const done = (meta) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    v.onloadedmetadata = () => done({
      duration: Math.max(0, Math.round(Number(v.duration) || 0)),
      ratio: v.videoWidth > 0 && v.videoHeight > 0
        ? Math.round((v.videoWidth / v.videoHeight) * 10000) / 10000
        : null
    });
    v.onerror = () => done({ duration: 0, ratio: null });
    setTimeout(() => done({ duration: 0, ratio: null }), 5000);
    v.src = url;
  } catch (e) { resolve({ duration: 0, ratio: null }); }
});
// 视频时长格式化见 utils/mediaTime（兼容 'mm:ss' 字符串与秒数，0/空不展示）
const selectVideo = () => openMediaPicker('video')

// ==================== 阅后即焚 / 付费查看的查看入口 ====================
// 打开一条媒体消息：未付费先引导支付，阅后即焚走安全查看器，其余走普通预览。
const openMediaMessage = (msg) => {
  if (!msg) return
  if (msg.locked) {
    confirmUnlockPaidMessage(msg)
    return
  }
  // 阅后即焚：接收方只能在安全查看器里看一次，看完即焚
  if (msg.burnAfterRead && !msg.isOwn) {
    openBurnMedia(msg)
    return
  }
  if (msg.type === 'video') {
    previewVideoUrl.value = msg.content
    showVideoPreview.value = true
    return
  }
  previewImage(msg)
}

const openBurnMedia = (msg) => {
  burnMedia.value = {
    url: msg.content || msg.mediaUrl || '',
    type: msg.type === 'video' ? 'video' : 'image',
    messageId: msg.id
  }
  showBurnViewer.value = true
}

// 内容真正渲染出来才算「看过一次」：此时才上报服务端销毁
const onBurnViewed = async () => {
  const messageId = Number(burnMedia.value.messageId)
  if (!messageId) return
  try {
    const res = await chatService.markBurnViewed(messageId)
    const viewedAt = Number(res && res.data && res.data.viewedAt) || Math.floor(Date.now() / 1000)
    const idx = messages.value.findIndex(m => m.id === messageId)
    if (idx > -1) {
      messages.value[idx] = Object.assign({}, messages.value[idx], { burnViewed: true, burnViewedAt: viewedAt })
    }
  } catch (error) {
    // 上报失败也要在本地销毁：服务端读接口已按「只可查看 1 次」过滤，不销毁等于本地还能再看
    toast.error((error && error.message) || '销毁失败')
  }
}

// 关闭查看器：已查看过的焚毁内容直接从会话里移除（服务端同样已销毁）
const onBurnClose = () => {
  showBurnViewer.value = false
  const messageId = Number(burnMedia.value.messageId)
  const idx = messages.value.findIndex(m => m.id === messageId)
  if (idx > -1 && messages.value[idx].burnViewed) {
    messages.value.splice(idx, 1)
  }
  burnMedia.value = { url: '', type: 'image', messageId: 0 }
}

const onBurnBlocked = (message) => {
  toast.error(message || '该内容禁止截屏')
}

// 付费查看：确认金额后扣款解锁（走钱包余额，与礼物/私密帖同一支付体系）
const confirmUnlockPaidMessage = async (msg) => {
  const price = Number(msg.payPrice) || 0
  if (price <= 0) return
  const label = msg.type === 'video' ? '视频' : '图片'
  const balance = Number(userStore.balance) || 0
  if (balance < price) {
    toast.error(`余额不足，还需 ${(price - balance).toFixed(2)} 金币`)
    return
  }
  const ok = await showConfirm(`确定支付 ${price} 金币解锁该${label}吗？解锁后不可退款。`)
  if (!ok) return
  try {
    const res = await chatService.unlockPaidMessage(msg.id)
    const data = res && res.data
    const idx = messages.value.findIndex(m => m.id === msg.id)
    if (idx > -1) {
      const url = (data && data.mediaUrl) || (data && data.content) || ''
      messages.value[idx] = Object.assign({}, messages.value[idx], {
        locked: false,
        paidUnlocked: true,
        // 未解锁时本地拿不到媒体地址，解锁成功后由服务端回传，气泡立即渲染
        content: url || messages.value[idx].content,
        mediaUrl: url || messages.value[idx].mediaUrl,
        thumbnail: msg.type === 'video' ? (url || messages.value[idx].thumbnail) : messages.value[idx].thumbnail,
        duration: (data && data.duration) || messages.value[idx].duration
      })
    }
    // 本地余额同步扣减，避免回到钱包页才看到变化
    userStore.updateBalance(-price)
    toast.success('解锁成功')
  } catch (error) {
    toast.error((error && error.message) || '解锁失败')
  }
}

// 下载/保存媒体到本机：App 用 uni API 存相册，H5 用 <a download> 触发浏览器下载
const downloadMedia = async (msg) => {
  const url = msg.content || msg.mediaUrl || ''
  if (!url) { toast.error('内容不存在'); return }
  if (msg.burnAfterRead) { toast.error('阅后即焚内容不支持保存'); return }
  if (msg.locked) { toast.error('请先付费解锁'); return }
  try {
    if (isApp && typeof uni !== 'undefined') {
      uni.showLoading({ title: '保存中' })
      const res = await new Promise((resolve, reject) => {
        uni.downloadFile({ url, success: resolve, fail: reject })
      })
      const tempPath = res.tempFilePath
      if (!tempPath) throw new Error('下载失败')
      await new Promise((resolve, reject) => {
        const fail = (e) => reject(e || new Error('保存失败'))
        if (msg.type === 'video') {
          uni.saveVideoToPhotosAlbum({ filePath: tempPath, success: resolve, fail })
        } else {
          uni.saveImageToPhotosAlbum({ filePath: tempPath, success: resolve, fail })
        }
      })
      uni.hideLoading()
      toast.success('已保存到相册')
      return
    }
    const a = document.createElement('a')
    a.href = url
    a.download = ''
    a.rel = 'noopener'
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    toast.success('已开始下载')
  } catch (error) {
    try { if (typeof uni !== 'undefined' && uni.hideLoading) uni.hideLoading() } catch (e) { /* 忽略 */ }
    toast.error((error && (error.errMsg || error.message)) || '保存失败')
  }
}

const previewVideo = (msg) => {
  previewVideoUrl.value = msg.content;
  showVideoPreview.value = true;
};
const selectLocation = () => {
  showLocationSelector.value = true;
  showAdd.value = false;
};
const onProvinceChange = () => {
  locationSearch.value = '';
  selectedCity.value = '';
  selectedDistrict.value = '';
  selectedTown.value = '';
  selectedStreet.value = '';
  if (selectedProvince.value) {
    cities.value = cityData[selectedProvince.value] || [];
  } else {
    cities.value = [];
  }
  districts.value = [];
  towns.value = [];
  streets.value = [];
};
const onCityChange = () => {
  locationSearch.value = '';
  selectedDistrict.value = '';
  selectedTown.value = '';
  selectedStreet.value = '';
  if (selectedCity.value && selectedProvince.value) {
    const city = cities.value.find(c => c.code === selectedCity.value);
    districts.value = city ? city.districts : [];
  } else {
    districts.value = [];
  }
  towns.value = [];
  streets.value = [];
};
// 选中区县后按需加载乡级数据（懒加载），按名称拆分：towns 用于乡镇下拉，streets 仅用于定位时自动填充街道输入框
const onDistrictChange = async (keepSearch = false) => {
  if (!keepSearch) locationSearch.value = '';
  selectedTown.value = '';
  selectedStreet.value = '';
  towns.value = [];
  streets.value = [];
  if (!selectedDistrict.value) return;
  try {
    const names = (streetData && streetData[selectedDistrict.value]) || [];
    const townNames = [];
    const streetNames = [];
    for (const n of names) {
      if (n.endsWith('街道')) streetNames.push(n);
      else townNames.push(n);
    }
    towns.value = townNames.map((n, i) => ({ code: 't' + i, name: n }));
    streets.value = streetNames.map((n, i) => ({ code: 's' + i, name: n }));
  } catch (e) {
    // 乡级数据加载失败，不影响选择区县发送
    towns.value = [];
    streets.value = [];
  }
};
// 选择乡镇后保留街道输入（街道为自定义文本，可与乡镇并存作为详细地址补充）
const onTownChange = () => {
  locationSearch.value = '';
};
// App 端没有浏览器 <select>：同一份省市数据用 uni picker(mode=selector) 回填，
// range 第 0 项对应原 select 的「请选择」占位，其余与 option 顺序一一对应
const toPickerRange = (list, placeholder) => [placeholder, ...((list || []).map((item) => item.name))];
const pickerIndex = (list, code) => {
  const index = (list || []).findIndex((item) => item.code === code);
  return index < 0 ? 0 : index + 1;
};
const nameByCode = (list, code, placeholder) => ((list || []).find((item) => item.code === code) || {}).name || placeholder;
const codeFromPicker = (list, value) => {
  const index = Number(value) || 0;
  return index > 0 ? (((list || [])[index - 1] || {}).code || '') : '';
};
const onProvincePick = (e) => {
  selectedProvince.value = codeFromPicker(provinces.value, e.detail.value);
  onProvinceChange();
};
const onCityPick = (e) => {
  selectedCity.value = codeFromPicker(cities.value, e.detail.value);
  onCityChange();
};
const onDistrictPick = (e) => {
  selectedDistrict.value = codeFromPicker(districts.value, e.detail.value);
  // 与 H5 的 select @change 传事件对象等价：保留已输入的搜索地址
  onDistrictChange(true);
};
const onTownPick = (e) => {
  selectedTown.value = codeFromPicker(towns.value, e.detail.value);
  onTownChange();
};
// 清洗逆地理编码返回的完整地址文本：按逗号拆分、去掉国家、省→街道正序、去重
const formatDisplayName = (raw) => {
  if (!raw) return '';
  let parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length && /^(中国|China)$/i.test(parts[parts.length - 1])) parts.pop();
  parts.reverse();
  const result = [];
  for (const p of parts) {
    if (!result.some((r) => r.includes(p) || p.includes(r))) result.push(p);
  }
  return result.join(' ');
};
const useCurrentLocation = async () => {
  // 拿到坐标后的逆地理编码 + 省市匹配只有一份：H5 的 navigator.geolocation 与 App 的
  // uni.getLocation 都先归一成 { coords } 再进 applyPosition，避免两套地址解析逻辑漂移
  const applyPosition = async (position) => {
      const { latitude, longitude } = position.coords;
      // 带超时的 JSON 请求：统一走 uni.request（H5/App 通用），
      // App WebView 里浏览器 fetch 会受 CORS/域名策略影响
      const fetchJson = (url) => new Promise((resolve, reject) => {
        uni.request({
          url,
          method: 'GET',
          timeout: 8000,
          dataType: 'json',
          success: (res) => {
            if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data);
            else reject(new Error(`HTTP ${res.statusCode}`));
          },
          fail: (err) => reject(new Error((err && err.errMsg) || 'network error'))
        });
      });
      // 依次尝试多个逆地理编码服务（国内高德/腾讯优先，需在 .env.local 配置 key），拿到中文地址
      const AMAP_KEY = import.meta.env.VITE_AMAP_KEY || '';
      const QQMAP_KEY = import.meta.env.VITE_QQMAP_KEY || '';
      let addr = null;
      let display = '';
      const providers = [
        {
          name: 'amap',
          build: () => (AMAP_KEY ? `https://restapi.amap.com/v3/geocode/regeo?location=${longitude},${latitude}&key=${AMAP_KEY}&extensions=base` : ''),
          parse: (d) => {
            if (!d || d.status !== '1' || !d.regeocode) throw new Error('amap empty');
            const c = d.regeocode.addressComponent || {};
            return {
              addr: {
                province: c.province || '',
                city: c.city || c.province || '',
                district: c.district || '',
                township: c.township || '',
                road: (c.streetNumber && c.streetNumber.street) || ''
              },
              display: d.regeocode.formatted_address || ''
            };
          }
        },
        {
          name: 'qqmap',
          build: () => (QQMAP_KEY ? `https://apis.map.qq.com/ws/geocoder/v1/?location=${latitude},${longitude}&key=${QQMAP_KEY}` : ''),
          parse: (d) => {
            if (!d || d.status !== 0 || !d.result) throw new Error('qqmap empty');
            const c = d.result.address_component || {};
            return {
              addr: {
                province: c.province || '',
                city: c.city || c.province || '',
                district: c.district || '',
                township: c.street || '',
                road: ''
              },
              display: d.result.address || ''
            };
          }
        },
        {
          name: 'nominatim',
          build: () => `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=zh`,
          parse: (d) => ({ addr: d.address || {}, display: d.display_name || '' })
        },
        {
          name: 'bigdatacloud',
          build: () => `https://bigdatacloudapi.com/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
          parse: (d) => ({
            addr: {
              province: d.principalSubdivision || d.region || '',
              city: d.subregion || d.city || '',
              district: d.locality || d.city || ''
            },
            display: [d.locality, d.city, d.subregion, d.principalSubdivision].filter(Boolean).join(', ')
          })
        }
      ];
      for (const p of providers) {
        const url = p.build();
        if (!url) continue;
        try {
          const data = await fetchJson(url);
          const r = p.parse(data);
          addr = r.addr;
          display = r.display;
          break;
        } catch (e) {
          // 该服务失败，尝试下一个
        }
      }
      const provinceName = (addr && (addr.province || addr.state || addr.region)) || '';
      const cityName = (addr && (addr.city || addr.town || addr.county || addr.municipality)) || '';
      const districtName = (addr && (addr.suburb || addr.district || addr.city_district || addr.quarter || addr.neighbourhood)) || '';
      // 优先用服务返回的完整地址文本，否则手工拼接
      const fullAddress = formatDisplayName(display) || [districtName, cityName, provinceName].filter(Boolean).join(' ');
      if (!fullAddress) {
        // 全部逆编码服务都失败，最后才回退为坐标
        locationSearch.value = `${latitude.toFixed(4)}°N, ${longitude.toFixed(4)}°E`;
        toast.info('逆地理编码服务不可用，已使用坐标，可手动修改地址');
        return;
      }
      // 在本地省市联动数据中匹配（匹配不上也不影响发送）
      const province = provinces.value.find(
        (p) =>
          p.name === provinceName ||
          p.name.replace('省', '').replace('市', '') === provinceName.replace('省', '').replace('市', '')
      );
      if (province) {
        selectedProvince.value = province.code;
        onProvinceChange();
        const city = (cityData[province.code] || []).find(
          (c) => c.name === cityName || c.name.includes(cityName) || cityName.includes(c.name)
        );
        if (city) {
          selectedCity.value = city.code;
          onCityChange();
          const district = (city.districts || []).find(
            (d) => d.name === districtName || d.name.includes(districtName) || districtName.includes(d.name)
          );
          if (district) {
            selectedDistrict.value = district.code;
            // 加载乡镇/街道后尝试匹配（township 来自高德/腾讯的乡镇或街道名）
            await onDistrictChange(true);
            const streetName = (addr && (addr.road || addr.township || addr.neighbourhood || addr.quarter)) || '';
            if (streetName) {
              const match = (list) => list.find(
                (s) => s.name === streetName || s.name.includes(streetName) || streetName.includes(s.name)
              );
              const inStreet = match(streets.value);
              const inTown = match(towns.value);
              if (inStreet) {
                // 街道为自由输入，填入匹配到的街道名（可再修改）
                selectedStreet.value = inStreet.name;
              } else if (inTown) {
                selectedTown.value = inTown.code;
              } else {
                // 匹配不到行政区划街道时，把逆地理编码的道路名作为默认值填入
                selectedStreet.value = streetName;
              }
            }
          }
        }
      }
      // 完整地址填入搜索框，可直接发送
      locationSearch.value = fullAddress;
      toast.success('已获取当前位置，可直接发送');
  };
  if (isApp) {
    if (typeof uni === 'undefined' || typeof uni.getLocation !== 'function') {
      toast.error('当前环境不支持定位');
      return;
    }
    toast.info('正在获取当前位置…');
    uni.getLocation({
      type: 'gcj02',
      success: (res) => {
        applyPosition({ coords: { latitude: Number(res.latitude), longitude: Number(res.longitude) } });
      },
      fail: (err) => {
        const text = String((err && err.errMsg) || '');
        toast.error(/auth|deny|denied|permission/i.test(text)
          ? '定位权限被拒绝，请在系统设置中开启定位权限'
          : '无法获取位置，请手动选择');
      }
    });
    return;
  }
  if (!navigator.geolocation) {
    toast.error('当前浏览器不支持定位，请手动选择位置');
    return;
  }
  toast.info('正在获取当前位置…');
  navigator.geolocation.getCurrentPosition(
    (position) => { applyPosition(position); },
    (error) => {
      let msg = '无法获取位置，请手动选择';
      switch (error.code) {
        case error.PERMISSION_DENIED:
          msg = '定位权限被拒绝，请在浏览器地址栏/系统设置中开启定位权限';
          break;
        case error.POSITION_UNAVAILABLE:
          msg = '暂时无法获取你的位置，请手动选择';
          break;
        case error.TIMEOUT:
          msg = '定位超时，请稍后重试或手动选择';
          break;
      }
      toast.error(msg);
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
  );
};
const sendLocation = async () => {
  const provinceName = provinces.value.find(p => p.code === selectedProvince.value)?.name || '';
  const cityName = cities.value.find(c => c.code === selectedCity.value)?.name || '';
  const districtName = districts.value.find(d => d.code === selectedDistrict.value)?.name || '';
  const townName = towns.value.find(t => t.code === selectedTown.value)?.name || '';
  const streetName = selectedStreet.value.trim() || '';
  // 直辖市/特别行政区 city 与 province 同名，去掉重复的 city
  const addressParts = [provinceName];
  if (cityName && cityName !== provinceName) addressParts.push(cityName);
  if (districtName) addressParts.push(districtName);
  if (townName) addressParts.push(townName);
  if (streetName) addressParts.push(streetName);
  const address = addressParts.join(' ');
  // 优先使用搜索框里的地址（定位/手动输入的详细地址），其次用省市区拼接
  const content = locationSearch.value.trim() || address;
  if (!content) {
    toast.error('请先使用当前位置或搜索地址');
    return;
  }
  const msgId = Date.now();
  const newMessage = {
    id: msgId,
    isOwn: true,
    type: 'location',
    title: '我的位置',
    content,
    showTime: messages.value.length === 0 ||
      (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
    status: 'sending',
    createTime: Date.now()
  };
  messages.value.push(newMessage);
  scrollToBottom();
  showLocationSelector.value = false;
  try {
    // 位置消息走统一消息接口（type=4），content 承载地址文本
    await chatService.sendMessage(userInfo.value.userId, content, 4, '', 0);
    const index = messages.value.findIndex(m => m.id === msgId);
    if (index > -1) {
      messages.value[index].status = 'sent';
    }
  } catch (error) {
    const index = messages.value.findIndex(m => m.id === msgId);
    if (index > -1) {
      messages.value[index].status = 'failed';
    }
  }
};
const selectGift = () => {
  showGiftPanel.value = true;
  showAdd.value = false;
};
const selectRedPacket = () => {
  showRedPacketPanel.value = true;
  showAdd.value = false;
};
// 《未完成事项清单》C-1：红包领取。服务端 /api/gift/redpacket/receive 已实现事务领取 +
// 防重复 + 过期校验，前端只需在气泡点击时调用并如实展示结果（金额/已领取/已领完）。
const formatAmount = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
};

const openRedPacket = async (msg) => {
  if (!msg || msg.type !== 'redpacket') return;
  if (msg.isOwn) {
    toast.info('这是你发出的红包，不能领取');
    return;
  }
  if (msg.packetReceived) {
    toast.success(`已领取 ${formatAmount(msg.packetAmount)} 金币`);
    return;
  }
  if (msg.packetExpired) {
    toast.info('红包已过期或已被领完');
    return;
  }
  if (msg.receiving) return;
  if (!msg.packetNo) {
    toast.error('红包信息缺失，请重新进入会话后再试');
    return;
  }

  msg.receiving = true;
  try {
    const res = await giftService.receiveRedPacket(msg.packetNo);
    const data = (res && res.data) || {};
    const amount = data.amount != null ? data.amount : data.money;
    msg.packetReceived = true;
    msg.packetAmount = Number(amount) || 0;
    toast.success(`领取成功 +${formatAmount(msg.packetAmount)}`);
    userStore.fetchUserInfo().catch(() => {});
  } catch (error) {
    const message = error && error.message ? error.message : '领取失败，请稍后重试';
    if (/已领取/.test(message)) msg.packetReceived = true;
    else if (/领完|过期/.test(message)) msg.packetExpired = true;
    toast.error(message);
  } finally {
    msg.receiving = false;
  }
};

const handleSendRedPacket = (data) => {
  const { type, amount, count, message, packetNo } = data;
  const msgId = Date.now();
  const newMessage = {
    id: msgId,
    isOwn: true,
    type: 'redpacket',
    redPacketType: type,
    amount: amount,
    count: count,
    message: message,
    // C-1：服务端发送响应里带 packetNo；本地乐观气泡也带上，刷新前后语义一致
    packetNo: packetNo || '',
    showTime: messages.value.length === 0 ||
      (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
    status: 'sending',
    createTime: Date.now()
  };
  messages.value.push(newMessage);
  scrollToBottom();
  // 红包已在面板内经 /api/gift/redpacket/send 提交，服务端已扣款，这里不再本地扣减，改为同步余额
  userStore.fetchUserInfo().catch(() => {});
  setTimeout(() => {
    const index = messages.value.findIndex(m => m.id === msgId);
    if (index > -1) {
      messages.value[index].status = 'sent';
    }
  }, 500);
};
const giftEffect = ref(null);
const isVideoUrl = (url) => /\.mp4(\?|$)/i.test(url || '');
const triggerGiftEffect = (gift, count) => {
  giftEffect.value = { icon: gift.icon, name: gift.name, count, animation: gift.animation || gift.giftAnimation || '' };
  setTimeout(() => {
    giftEffect.value = null;
  }, 3000);
};
// 审计 B-22：礼物发送在途窗口复用同一幂等键——双击/重试被服务端识别为重复提交
// （回放首次结果，不重复扣款）；本次请求完结后清空，下一次发送生成新键。
let giftSendIdemKey = '';
const handleSendGift = async (data) => {
  const { gift, count, giftType = 0, animation = '' } = data;
  const msgId = Date.now();
  const newMessage = {
    id: msgId,
    isOwn: true,
    type: 'gift',
    icon: gift.icon,
    name: gift.name,
    count: count,
    giftType: giftType,
    showTime: messages.value.length === 0 ||
      (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
    status: 'sending',
    createTime: Date.now()
  };
  messages.value.push(newMessage);
  scrollToBottom();
  try {
    // 调用后端赠送礼物（服务端扣款/分账），成功后同步余额
    if (!giftSendIdemKey) giftSendIdemKey = newIdempotencyKey();
    const idemKey = giftSendIdemKey;
    await giftService.sendGift(userInfo.value.userId, gift.id, count, idemKey);
    const index = messages.value.findIndex(m => m.id === msgId);
    if (index > -1) messages.value[index].status = 'sent';
    await userStore.fetchUserInfo().catch(() => {});
    if (Number(giftType) === 1 || animation) {
      triggerGiftEffect(gift, count);
    }
  } catch (error) {
    const index = messages.value.findIndex(m => m.id === msgId);
    if (index > -1) messages.value[index].status = 'failed';
    toast.error(error.message || '礼物发送失败');
  } finally {
    // 在途窗口结束：下一次发送用新幂等键（见 B-22 注释）
    giftSendIdemKey = '';
  }
};
// U-22：从聊天发起通话时识别「搭子订单通话」，把 companion/orderId 传给通话页，
// 后端 endCall 才会在 is_companion_call=1 时生成计费单并扣款/分账。
const resolveCallContext = async () => {
  const peerId = Number(userInfo.value.userId);
  const ctx = { companion: false, orderId: 0 };
  if (!peerId) return ctx;
  try {
    await gamesService.getCompanionDetail(peerId);
    ctx.companion = true;
  } catch (e) { /* 非搭子 */ }
  if (ctx.companion) {
    try {
      const res = await gamesService.getOrders({ role: 'user', pageSize: 20 });
      const list = res?.data?.list || res?.data || [];
      const active = (Array.isArray(list) ? list : []).find(order =>
        Number(order.targetUserId || order.target_user_id) === peerId &&
        [1, 2].includes(Number(order.status))
      );
      ctx.orderId = Number(active?.orderId || active?.id) || 0;
    } catch (e) { /* 订单查询失败不阻断通话 */ }
  }
  return ctx;
};

const goCall = (type) => {
  const peerId = Number(userInfo.value.userId);
  if (!peerId) return;
  return resolveCallContext().then(ctx => {
    const query = {};
    if (ctx.companion) query.companion = '1';
    if (ctx.orderId) query.orderId = String(ctx.orderId);
    router.push({ path: `/call/${peerId}/${type}`, query });
  });
};

const makeCall = () => {
  openCallConfirm('audio');
};
const makeVideoCall = () => {
  openCallConfirm('video');
};
const previewImage = (msg) => {
 previewImageUrl.value = msg.content;
 showImagePreview.value = true;
};
// 右键菜单里的下载：先关菜单再执行，避免遮罩挡住 uni 的保存授权弹窗
const downloadAndClose = async (msg) => {
 showMessageContextMenu.value = false;
 await downloadMedia(msg);
};
const MESSAGE_TYPE_MAP = { 0: 'text', 1: 'audio', 2: 'image', 3: 'video', 4: 'location', 5: 'audio', 6: 'gift', 7: 'redpacket' }
const getMessageTypeName = (type) => MESSAGE_TYPE_MAP[type] || 'text'

// 礼物/红包消息（type 6/7）的 content 是结构化 JSON，历史加载时还原为气泡所需字段
const parseStructuredMessage = (typeName, content) => {
 if (typeName !== 'gift' && typeName !== 'redpacket') return null
 try {
  const parsed = JSON.parse(content)
  return parsed && parsed.kind ? parsed : null
 } catch (e) {
  return null
 }
}

const handleMessageClick = (msg) => {
 if (import.meta.env.DEV) console.log('点击消息:', msg);
};
const showMessageMenu = (msg, event) => {
 selectedMessage.value = msg;
 // 先在视口外渲染一帧量出菜单真实宽高，再把 left/top 钳制进视口：
 // 原来直接用 clientX/clientY，右键消息靠近右边缘/底部时菜单会被裁掉一截
 contextMenuStyle.value = { left: '-9999px', top: '-9999px' };
 showMessageContextMenu.value = true;
 nextTick(() => {
  const el = contextMenuRef.value && contextMenuRef.value.$el
   ? contextMenuRef.value.$el
   : contextMenuRef.value;
  let viewW = 0;
  let viewH = 0;
  try {
   const info = uni.getSystemInfoSync();
   viewW = info.windowWidth || 0;
   viewH = info.windowHeight || 0;
  } catch (e) { /* 非 uni 环境走 window */ }
  if (!viewW && typeof window !== 'undefined') viewW = window.innerWidth;
  if (!viewH && typeof window !== 'undefined') viewH = window.innerHeight;
  const pos = clampPopoverPosition({
   x: event.clientX,
   y: event.clientY,
   width: (el && el.offsetWidth) || 160,
   height: (el && el.offsetHeight) || 240,
   viewportWidth: viewW,
   viewportHeight: viewH
  });
  contextMenuStyle.value = {
   left: `${pos.left}px`,
   top: `${pos.top}px`
  };
 });
};
const revokeMessage = async (msg) => {
 showMessageContextMenu.value = false;
 if (await showConfirm('确定要撤回这条消息吗？')) {
 try {
  await chatService.revokeMessage(msg.id);
  // 通知对方实时替换为「已撤回」，否则对方要重新拉取才看得到
  socketService.emit('revoke_message', {
   toId: userInfo.value.userId,
   messageId: msg.id
  });
  const index = messages.value.findIndex(m => m.id === msg.id);
  if (index > -1) {
   messages.value[index].content = '【消息已撤回】';
   messages.value[index].type = 'system';
  }
 } catch (error) {
  toast.error(error.message || '撤回失败');
 }
 }
};
const copyMessage = async (msg) => {
 if (msg.type === 'text') {
   if (isApp) {
     // App WebView 里 navigator.clipboard 常因非安全上下文不可用，改用 uni 原生剪贴板
     if (typeof uni !== 'undefined' && typeof uni.setClipboardData === 'function') {
       try {
         await new Promise((resolve, reject) => {
           uni.setClipboardData({ data: msg.content, success: resolve, fail: reject })
         })
         toast.success('已复制')
       } catch (e) {
         toast.error('复制失败，请手动复制')
       }
     } else {
       toast.error('复制失败，请手动复制')
     }
     showMessageContextMenu.value = false
     return
   }
   try {
     await navigator.clipboard.writeText(msg.content)
     toast.success('已复制')
   } catch {
     toast.error('复制失败，请手动复制')
   }
 }
 showMessageContextMenu.value = false
}
const loadForwardFriends = async () => {
  try {
    const res = await chatService.getChatList(1, 50);
    const data = res && res.data;
    const rows = Array.isArray(data) ? data : ((data && data.list) || []);
    forwardFriends.value = rows.map(c => ({
      id: Number(c.toId || c.fromId || c.id),
      nickName: c.nickname || c.nickName || '用户',
      avatar: c.avatar || DEFAULT_AVATAR,
      isOnline: !!c.online
    })).filter(friend => friend.id && friend.id !== userInfo.value.userId);
  } catch (error) {
    console.error('加载转发好友失败:', error);
    toast.error('好友列表加载失败');
  }
};

const forwardMessage = (msg) => {
 selectedMessage.value = msg;
 showMessageContextMenu.value = false;
 showForwardPanel.value = true;
  if (!forwardFriends.value.length) loadForwardFriends();
};
const confirmForward = (friend) => {
 if (selectedMessage.value) {
 const forwardedMsg = {
 ...selectedMessage.value,
 id: Date.now(),
 isOwn: true,
 status: 'sending',
 createTime: Date.now()
 };
 chatService.sendMessage(
 friend.id,
 selectedMessage.value.content,
 getMessageTypeCode(selectedMessage.value.type)
 ).then(() => {
 toast.success(`已转发给 ${friend.nickName}`);
 });
 }
 showForwardPanel.value = false;
};
const getMessageTypeCode = (type) => {
 const typeMap = {
 text: 0,
 image: 2,
 video: 3,
 audio: 1,
 location: 4,
 // C-10：与 MESSAGE_TYPE_MAP / 后端消息类型表对齐（6=礼物 7=红包），此前误映射为 5/6
 gift: 6,
 redpacket: 7
 };
 return typeMap[type] || 0;
};
// 重发失败消息：文本/位置直接重发；媒体消息若上次已上传成功（content 已是真实 URL）
// 只重发消息，否则用发送时保留在 msg.file 上的原文件重新上传后再发。
const retrySend = async (msg) => {
 const setStatus = (status) => {
 const idx = messages.value.findIndex(m => m.id === msg.id);
 if (idx > -1) {
 messages.value[idx].status = status;
 }
 };
 setStatus('sending');
 try {
 if (msg.type === 'text') {
 await chatService.sendMessage(userInfo.value.userId, msg.content, 0);
 } else if (msg.type === 'location') {
 await chatService.sendMessage(userInfo.value.userId, msg.content, 4, '', 0);
 } else if (msg.type === 'image' || msg.type === 'video') {
   let url = /^https?:\/\//.test(msg.content || '') ? msg.content : '';
   if (!url) {
     if (!msg.file) {
       toast.error('原文件已不可用，请重新选择发送');
       setStatus('failed');
       return;
     }
     const idx = messages.value.findIndex(m => m.id === msg.id);
     const result = await uploadFile(msg.file, msg.type, (p) => {
       if (idx > -1) messages.value[idx] = Object.assign({}, messages.value[idx], { progress: p });
     });
     url = result.data.url;
     msg.content = url;
     if (msg.type === 'video') msg.thumbnail = url;
   }
   // 重发必须带上原发送方式，否则阅后即焚/付费查看会在重发后退化成普通消息
   await chatService.sendMessage(
     userInfo.value.userId,
     url,
     msg.type === 'image' ? 2 : 3,
     url,
     msg.type === 'video' ? (Number(msg.duration) || undefined) : undefined,
     {
       burnAfterRead: !!msg.burnAfterRead,
       payPrice: Number(msg.payPrice) || 0,
       fileSize: Number(msg.fileSize) || 0,
       mediaMeta: msg.mediaMeta || undefined
     }
   );
 } else if (msg.type === 'audio') {
 let mediaUrl = /^https?:\/\//.test(msg.content || '') ? msg.content : '';
 if (!mediaUrl) {
 if (!msg.file) {
 toast.error('原录音已不可用，请重新录制');
 setStatus('failed');
 return;
 }
 const result = await uploadFile(msg.file, 'audio');
 mediaUrl = result.data.url;
 msg.content = mediaUrl;
 }
 // 后端 sendMessage 要求 content 非空，语音用占位文本承载，音频地址放 mediaUrl
 await chatService.sendMessage(userInfo.value.userId, '[语音]', 1, mediaUrl, msg.duration);
 } else {
 setStatus('failed');
 return;
 }
 setStatus('sent');
 } catch (error) {
 setStatus('failed');
 }
};
const mapHistoryMessage = (item) => {
  const typeName = getMessageTypeName(item.type);
  const structured = parseStructuredMessage(typeName, item.content);
  const base = {
    id: item.id,
    isOwn: item.fromId === myInfo.value.userId,
    type: typeName,
    content: item.content,
    mediaUrl: item.mediaUrl || '',
    duration: item.duration || 0,
    showTime: true,
    status: item.isRead ? 'read' : 'sent',
    createTime: item.sendTime ? item.sendTime * 1000 : Date.now(),
    expireAt: Number(item.expireAt) || 0,
    readAt: Number(item.readAt) || 0,
    destroyAt: Number(item.destroyAt) || 0,
    // 媒体发送扩展：原图元数据 + 阅后即焚 + 付费查看
    fileSize: Number(item.fileSize) || 0,
    mediaMeta: item.mediaMeta || null,
    burnAfterRead: !!item.burnAfterRead,
    burnViewed: !!item.burnViewed,
    burnViewedAt: Number(item.burnViewedAt) || 0,
    payPrice: Number(item.payPrice) || 0,
    locked: !!item.locked,
    paidUnlocked: !!item.paidUnlocked
  };
  // 已撤回消息优先按撤回态渲染：历史接口是刷新后唯一的真相来源，不能把原文显示回来
  if (isRevokedMessage(item) || isChatMessageExpired(item.expireAt)) return applyRevokedState(base);
  if (!structured) return base;
  if (typeName === 'gift') {
    return Object.assign(base, {
      icon: structured.icon || '',
      name: structured.name || '',
      count: Number(structured.count) || 1,
      giftType: Number(structured.giftType) || 0,
      animation: structured.animation || ''
    });
  }
  return Object.assign(base, {
    packetNo: structured.packetNo || '',
    amount: Number(structured.amount) || 0,
    count: Number(structured.count) || 1,
    message: structured.message || ''
  });
};

const messagePage = ref(1);
const hasMoreMessages = ref(false);
const loadingOlder = ref(false);

const loadMessages = async () => {
  try {
    loadingMessages.value = true;
    const response = await chatService.getMessages(userInfo.value.userId, 1, 20);
    const data = response && response.data;
    const list = Array.isArray(data) ? data : ((data && data.list) || []);
    messages.value = list.map(mapHistoryMessage);
    messagePage.value = 1;
    hasMoreMessages.value = messages.value.length < (Number(data && data.total) || messages.value.length);
    // 给尚未到期的消息挂上展示倒计时（到期后本机自动切成「已撤回」）
    messages.value.forEach((m) => { if (m.expireAt > 0) scheduleExpireAt(m, m.expireAt); });
    // 已读销毁：服务端可能已算好 destroyAt（例如另一台设备读过），到点移除气泡
    messages.value.forEach((m) => { if (m.destroyAt > 0) scheduleDestroyAt(m, m.destroyAt); });
  } catch (error) {
    console.error('加载消息失败:', error);
    messages.value = [];
    toast.error('消息加载失败，请稍后重试');
  } finally {
    loadingMessages.value = false;
  }
};

// 上拉加载更早的历史消息：按页取，前置插入并保持当前滚动位置
const loadOlderMessages = async () => {
  if (loadingOlder.value || !hasMoreMessages.value) return;
  loadingOlder.value = true;
  try {
    const nextPage = messagePage.value + 1;
    const response = await chatService.getMessages(userInfo.value.userId, nextPage, 20);
    const data = response && response.data;
    const list = Array.isArray(data) ? data : ((data && data.list) || []);
    if (!list.length) {
      hasMoreMessages.value = false;
      return;
    }
    const older = list.map(mapHistoryMessage);
    const container = messagesRef.value;
    const previousHeight = container ? container.scrollHeight : 0;
    messages.value = [...older, ...messages.value];
    messagePage.value = nextPage;
    const total = Number(data && data.total);
    hasMoreMessages.value = Number.isFinite(total) ? messages.value.length < total : list.length === 20;
    older.forEach((m) => { if (m.expireAt > 0) scheduleExpireAt(m, m.expireAt); });
    older.forEach((m) => { if (m.destroyAt > 0) scheduleDestroyAt(m, m.destroyAt); });
    await nextTick();
    if (messagesRef.value) {
      messagesRef.value.scrollTop = messagesRef.value.scrollHeight - previousHeight;
    }
  } catch (error) {
    console.error('加载更早消息失败:', error);
  } finally {
    loadingOlder.value = false;
  }
};

const handleScroll = () => {
  if (messagesRef.value && messagesRef.value.scrollTop < 40) {
    loadOlderMessages();
  }
};
// 后台尝试通过 P2P 取回对方头像（失败保持原 URL，不阻塞渲染）
const upgradePeerAvatarViaP2P = () => {
 const peerId = userInfo.value.userId;
 const url = userInfo.value.avatar;
 if (!peerId || !url) return;
 upgradeViaP2P({ peerId, url, onBlob: (objectUrl) => { userInfo.value.avatar = objectUrl; objectUrls.add(objectUrl); } });
};

// 打开会话 / 收到新消息时清未读，并通过 socket 通知对方「我已读」
const markConversationRead = () => {
  const peerId = userInfo.value.userId;
  if (!peerId) return;
  chatService.markAsRead(peerId).then((res) => {
    const destroyAt = Number(res && res.data ? res.data.destroyAt : 0) || 0;
    // 通知对方「已读」；带上服务端算好的 destroyAt，发送方据此移除自己的气泡
    socketService.emit('message:read', { fromUserId: peerId, destroyAt });
    // 读取方本地：被读的对方消息按 destroyAt 消失（服务端已写入 destroy_at）
    if (destroyAt > 0) {
      messages.value
        .filter((m) => !m.isOwn && m.type !== 'system')
        .forEach((m) => scheduleDestroyAt(m, destroyAt));
    }
  }).catch(() => {
    socketService.emit('message:read', { fromUserId: peerId });
  });
};

// 保存监听器引用，便于组件卸载时精确移除（避免重复监听/消息重复处理）
const socketHandlers = {
 private_message: null,
 typing: null,
 message_revoked: null,
 'message:read': null,
 'media_burn_viewed': null,
 'media_unlocked': null
};
// 记录组件生命周期内创建的 blob URL，卸载时统一回收，防止内存泄漏
const objectUrls = new Set();
const revokeObjectUrl = (url) => {
 if (!url) return;
 try {
  URL.revokeObjectURL(url);
 } catch (e) { /* 忽略 */ }
 objectUrls.delete(url);
};
const setupSocketListeners = () => {
 // 订阅对端在线状态：服务端只允许有会话关系的对端订阅，并按其隐私开关换算在线/离线
 socketHandlers['presence:update'] = (data) => {
   if (userInfo.value.isVirtual) return;
   if (!data || Number(data.userId) !== Number(userInfo.value.userId)) return;
   userInfo.value.isOnline = data.online === true;
 };
 // 断线重连后服务端房间已丢失，需要重新订阅
 socketHandlers.connect = () => watchPeerPresence();
 socketHandlers.private_message = (data) => {
 if (data.fromId === userInfo.value.userId) {
 const newMessage = {
 id: data.id || Date.now(),
 isOwn: false,
 type: getMessageTypeName(data.type),
 content: data.content,
 duration: data.duration || 0,
 giftType: Number(data.giftType) || 0,
 icon: data.giftImage || data.icon || '',
 name: data.giftName || '',
 count: Number(data.giftCount) || 1,
 animation: data.giftAnimation || '',
 amount: Number(data.amount) || 0,
 message: data.message || '',
 packetNo: data.packetNo || '',
 showTime: messages.value.length === 0 ||
 (Date.now() - messages.value[messages.value.length - 1].createTime) > 300000,
 createTime: data.sendTime ? data.sendTime * 1000 : Date.now(),
 // 媒体发送扩展：付费内容服务端不下发原文（content 为空），这里只渲染遮罩
 fileSize: Number(data.fileSize) || 0,
 burnAfterRead: !!data.burnAfterRead,
 burnViewed: false,
 payPrice: Number(data.payPrice) || 0,
 locked: Number(data.payPrice) > 0,
 paidUnlocked: false
 };
 messages.value.push(newMessage);
 scrollToBottom();
 // 对方发来的消息若带自动撤回期限，同样按 expireAt 做展示倒计时（事实仍以服务端为准）
 scheduleExpireAt(newMessage, data.expireAt);
 if (Number(data.giftType) === 1 && (data.giftImage || data.giftAnimation)) {
   triggerGiftEffect({ icon: data.giftImage, name: data.giftName || '豪华礼物', animation: data.giftAnimation || '' }, data.giftCount || 1);
 }
 markConversationRead();
 }
 };
 socketHandlers.typing = (data) => {
 if (data.fromId === userInfo.value.userId) {
 typing.value = true;
 setTimeout(() => {
 typing.value = false;
 }, 2000);
 }
 };
 socketHandlers.message_revoked = (data) => {
 if (data.fromId === userInfo.value.userId) {
 const index = messages.value.findIndex(m => m.id === data.messageId);
 if (index > -1) {
 messages.value[index].content = '【消息已撤回】';
 messages.value[index].type = 'system';
 }
 }
 };
 socketHandlers['message:read'] = (data) => {
  // 对方已读：把自己发出的气泡全部置为已读
  if (String(data.fromUserId) !== String(userInfo.value.userId)) return;
  messages.value.forEach(m => { if (m.isOwn) m.status = 'read'; });
  // 已读自动销毁：按服务端（socket 侧夹取过的）destroyAt 移除自己发出的气泡
  const destroyAt = Number(data.destroyAt) || 0;
  if (destroyAt > 0) {
    messages.value
      .filter((m) => m.isOwn && m.type !== 'system')
      .forEach((m) => scheduleDestroyAt(m, destroyAt));
  }
  };
  // 对方查看了我发出的阅后即焚内容：气泡切成「已查看」占位（服务端已销毁原文）
  socketHandlers['media_burn_viewed'] = (data) => {
    if (!data || !data.messageId) return;
    const index = messages.value.findIndex(m => m.id === data.messageId);
    if (index > -1) {
      messages.value[index] = Object.assign({}, messages.value[index], {
        burnViewed: true,
        burnViewedAt: Number(data.viewedAt) || 0,
        content: ''
      });
    }
  };
  // 对方付费解锁了我发出的付费内容：标记已解锁并提示收益入账
  socketHandlers['media_unlocked'] = (data) => {
    if (!data || !data.messageId) return;
    const index = messages.value.findIndex(m => m.id === data.messageId);
    if (index > -1) {
      messages.value[index] = Object.assign({}, messages.value[index], { paidUnlocked: true });
    }
    toast.success(`对方已支付 ${Number(data.price) || 0} 金币解锁，收益 ${Number(data.income) || 0} 金币已入账`);
  };
  socketService.on('private_message', socketHandlers.private_message);
  socketService.on('typing', socketHandlers.typing);
  socketService.on('message_revoked', socketHandlers.message_revoked);
  socketService.on('message:read', socketHandlers['message:read']);
  socketService.on('media_burn_viewed', socketHandlers['media_burn_viewed']);
  socketService.on('media_unlocked', socketHandlers['media_unlocked']);
  socketService.on('presence:update', socketHandlers['presence:update']);
  socketService.on('connect', socketHandlers.connect);
  watchPeerPresence();
};

// 向服务端订阅对端在线状态（socket 未连接时会由 connect 事件重新触发）
const watchPeerPresence = () => {
  // 虚拟用户没有 socket 在线态，不订阅，避免服务端回 false 覆盖其配置的在线状态
  if (userInfo.value.isVirtual) return;
  const peerId = Number(userInfo.value.userId);
  if (!peerId) return;
  socketService.emit('presence:watch', { peerId });
};

// 与 setupSocketListeners 中的 on 一一对应，卸载时移除
const teardownSocketListeners = () => {
  const peerId = Number(userInfo.value.userId);
  if (peerId) socketService.emit('presence:unwatch', { peerId });
  Object.keys(socketHandlers).forEach((event) => {
    const handler = socketHandlers[event];
    if (handler) {
      socketService.off(event, handler);
      socketHandlers[event] = null;
    }
  });
};

onMounted(async () => {
 loadVipItems();
 const targetId = route.params.id;
 // 历史遗留：消息页「在线客服」曾把 targetId 写成字符串 kefu，导致 targetUserId=0 的空会话。
 // 统一导流到客服页（由客服页消费 /api/config/support 的真实客服账号）。
 if (targetId === 'kefu') {
   toast.info('请选择在线客服');
   router.replace('/customer-service');
   return;
 }
 const peerId = parseInt(targetId, 10);
 if (!peerId || peerId <= 0) {
   toast.error('会话对象不存在');
   router.replace('/preferred');
   return;
 }
 userInfo.value.userId = peerId;
 // 同步给全局 chat store：全局 private_message 监听据此判断「当前会话」，
 // 否则在聊天页收到消息仍会被累加未读（角标虚高且持久化）。
 chatStore.setCurrentChat({ userId: peerId });
 
 if (!localStorage.getItem(STORAGE_KEYS.TOKEN)) {
 router.replace('/login');
 return;
 }

 const userRes = await authService.getUserInfo();
 if (userRes?.code === 200 && userRes.data) {
   userStore.setUserInfo(userRes.data);
    // 刷新后也必须恢复「我是谁」，否则 isOwn 判定失败会把己方消息渲染成对方
    myInfo.value = {
      userId: Number(userRes.data.userId || userRes.data.id) || 0,
      nickName: userRes.data.nickname || userRes.data.nickName || '',
      avatar: userRes.data.avatar || DEFAULT_AVATAR
    };
 }

 // 对端资料：此前只拉了自己，聊天页头部昵称恒空、头像恒默认。
 // 失败时保留默认值，不阻塞消息加载。
 try {
   const peerRes = await authService.getUserInfo(peerId);
   const peer = peerRes && peerRes.data;
   if (peer) {
     userInfo.value.nickName = peer.nickname || peer.nickName || '';
     userInfo.value.avatar = peer.avatar || DEFAULT_AVATAR;
     userInfo.value.isOnline = peer.online === true;
   }
 } catch (e) {
  // 虚拟用户会话：/api/user/get 查不到（404），回退到虚拟用户资料，
  // 否则头部只剩空昵称 + 灰色默认头像（会话列表里却能看到对方的昵称头像）
  try {
    const vRes = await virtualUserService.getVirtualUser(peerId);
    const virtual = vRes && vRes.data;
    if (virtual) {
      userInfo.value.isVirtual = true
      userInfo.value.nickName = virtual.name || '';
      userInfo.value.avatar = virtual.avatar || DEFAULT_AVATAR;
      userInfo.value.isOnline = Number(virtual.online_status) === 1;
    }
  } catch (err) { /* 对端确实不存在：保留默认值，不阻塞收发 */ }
}

 // /api/user/get 不返回 online，单独探测一次对端在线状态；无会话关系时接口 403，按离线处理
 // 虚拟用户不参与 P2P 在线探测，否则会把刚读到的 online_status 覆盖成离线
 if (!userInfo.value.isVirtual) {
   checkPeerOnline(peerId).then((online) => {
     userInfo.value.isOnline = online;
   });
 }
 
 await loadMessages();
 scrollToBottom();
 setupSocketListeners();
 markConversationRead();
 upgradePeerAvatarViaP2P();
});
onUnmounted(() => {
 // 面板打开时离开页面需解绑外部点击判定，避免 listener 残留
 unbindAddPanelOutside()
 // 只清自己：切换会话时新页面可能已先 setCurrentChat，避免把新会话标记清掉
 if (chatStore.currentChatUser?.userId === userInfo.value.userId) chatStore.clearCurrentChat();
 teardownSocketListeners();
 clearExpireTimers();
 clearDestroyTimers();
 objectUrls.forEach((url) => {
  try {
   URL.revokeObjectURL(url);
  } catch (e) { /* 忽略 */ }
 });
 objectUrls.clear();
 // App 端录音器是全局原生资源，切页时主动取消，避免残留占用麦克风
 if (isApp && isRecording.value) audioRecorder.cancelRecord();
 if (audioPlayer) stopAudio();
 if (recordTimer) {
 clearInterval(recordTimer);
 }
 if (typingTimer) {
 clearTimeout(typingTimer);
 }
 // 「+」面板锁定过 body 滚动，离开页面时兜底恢复
 if (typeof document !== 'undefined') document.body.style.overflow = '';
});
</script>

<style scoped>
.chat-room {
  height: 100vh;
  height: 100dvh;
  background: var(--surface-sunken, #f2f3f7);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  /* 紧凑聊天头：桌面 68px、移动 60px + 状态栏；用 min-height 避免固定高度在 App 端
     被状态栏 padding 挤占后内容（44/48px 头像）溢出 */
  min-height: 68px;
  padding: calc(var(--status-bar-height, 0px) + 8px) 12px 8px;
  background: rgba(255, 255, 255, 0.94);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 10;
  flex-shrink: 0;
}

/* 返回按钮不再单独定制：统一走 global.css 的 .back-btn（移动端 38×38 渐变胶囊），
   与其它二级页保持一致；此前 44px 热区 + 36px 内嵌胶囊的写法会让本页返回键比别处小一圈。 */

.header-icon-btn {
  /* 头部通话/更多等图标按钮热区 44px */
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  touch-action: manipulation;
  align-items: center;
  justify-content: center;
  color: var(--text-primary);
  /* 跟随表面层令牌：写死 #f5f5f7 在深色模式下会是亮灰色圆底 */
  background: var(--surface-sunken, #f2f3f7);
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.15s ease;
}

.header-icon-btn:active {
  background: var(--surface-sunken, #ebebef);
  transform: scale(0.97);
}

.header-user {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0;
  border-radius: 12px;
  cursor: pointer;
}

.header-user:active {
  background: var(--surface-sunken, #f7f7fa);
}

.avatar-mini {
  /* 紧凑头部下头像收为 48px（原 80px 会顶满 68px 头部） */
  width: 48px;
  height: 48px;
  border-radius: 12px;
  overflow: hidden;
  flex-shrink: 0;
  padding: 2px;
  box-sizing: border-box;
  cursor: pointer;
}

/* 手机端再收一档到 44px，保证昵称单行完整展示 */
@media (max-width: 767px) {
  .avatar-mini {
    width: 44px;
    height: 44px;
    border-radius: 12px;
  }
}

.avatar-mini.avatar-frame {
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar-mini-img {
  width: 100%;
  height: 100%;
  border-radius: 8px;
  display: block;
}

.avatar-wrap-frame {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-wrap-frame .avatar {
  width: 34px;
  height: 34px;
  border-radius: 8px;
}

.header-user-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.header-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.nickname {
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary, #222222);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-status {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  /* 离线：黑灰色 */
  color: #6b7280;
  flex-shrink: 0;
  white-space: nowrap;
}

.header-status.online {
  color: #22c55e;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6b7280;
}

.header-status.online .status-dot {
  background: #22c55e;
}

.messages {
  flex: 1;
  padding: 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.messages::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

.empty-chat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-muted);
  font-size: 14px;
}

.empty-chat .empty-icon {
  opacity: 0.5;
}

.date-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 8px 0;
}

/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写，否则样式匹配数为 0 */
.date-divider text,
.date-divider uni-text {
  background: #ddd;
  color: var(--text-secondary);
  padding: 4px 12px;
  border-radius: 4px;
  font-size: 12px;
}

/* 首条消息时间：与日期同一行，弱化为无底色的灰色小字 */
.date-divider .divider-time {
  background: transparent;
  padding: 4px 0;
  color: var(--text-muted);
}

.message {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}

.message.own {
  flex-direction: row-reverse;
}

.avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  object-fit: cover;
  flex-shrink: 0;
}

.content {
  max-width: 70%;
  display: flex;
  flex-direction: column;
}

.message.own .content {
  align-items: flex-end;
}

.time {
  font-size: 12px;
  color: #aaa;
}

/* 时间 + 发送状态：贴在消息内容的右下角（与气泡右边缘对齐） */
.message-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  align-self: flex-end;
}

.bubble {
  padding: 10px 14px;
  border-radius: 16px;
  line-height: 1.5;
  word-break: break-word;
  position: relative;
}

.message.other .bubble {
  background: var(--surface, #fff);
  color: var(--text-primary);
  border-top-left-radius: 4px;
}

.message.own .bubble {
  background: var(--gradient-primary);
  color: white;
  border-top-right-radius: 4px;
}

/* 系统提示气泡（如「【消息已撤回】」）圆角收窄为 10px；
   只改三个角，保留 own 的右上小角 / other 的左上小角指向样式 */
.bubble.bubble-system {
  border-top-left-radius: 10px;
  border-bottom-left-radius: 10px;
  border-bottom-right-radius: 10px;
}

.system-text {
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
}

.recalled-text {
  font-size: 12px;
  color: var(--text-muted);
  font-style: italic;
}

.image-msg {
  max-width: 200px;
  max-height: 200px;
  border-radius: 8px;
  object-fit: cover;
}

.audio-msg {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 80px;
}

.audio-msg .waveform {
  display: flex;
  align-items: center;
  gap: 2px;
}

.audio-msg .bar {
  width: 4px;
  height: 16px;
  background: currentColor;
  border-radius: 2px;
  animation: wave 0.5s ease-in-out infinite;
}

@keyframes wave {
  0%, 100% { height: 8px; }
  50% { height: 20px; }
}

.audio-msg .duration {
  font-size: 13px;
}

.status {
  margin-top: 0;
  display: flex;
  align-items: center;
}

.send-status {
  font-size: 12px;
  color: var(--text-muted);
}

.send-status.failed {
  color: var(--color-danger);
  cursor: pointer;
}

.read-icon {
  color: var(--color-primary);
}

.typing-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-muted);
  padding: 8px 0;
}

.typing-dots {
  display: flex;
  gap: 3px;
}

/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写，否则样式匹配数为 0 */
.typing-dots text,
.typing-dots uni-text {
  width: 6px;
  height: 6px;
  background: #999;
  border-radius: 50%;
  animation: typing 1.4s infinite ease-in-out;
}

.typing-dots text:nth-child(1), .typing-dots uni-text:nth-child(1) { animation-delay: 0s; }
.typing-dots text:nth-child(2), .typing-dots uni-text:nth-child(2) { animation-delay: 0.2s; }
.typing-dots text:nth-child(3), .typing-dots uni-text:nth-child(3) { animation-delay: 0.4s; }

@keyframes typing {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.5; }
  40% { transform: scale(1); opacity: 1; }
}

.bottom-bar {
  display: flex;
  align-items: center;
  /* 固定总高 64px（border-box 含 padding）：
     手机端内边距收至 10px，让 44px 图标热区刚好完整容纳，底部安全区保留 */
  height: 64px;
  box-sizing: border-box;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0));
  background: var(--surface, #fff);
  border-top: 1px solid var(--divider);
  gap: 6px;
  flex-shrink: 0;
  z-index: 20;
}

.voice-btn, .emoji-btn, .add-btn {
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 底部输入栏图标按钮统一 44×44 热区，视觉图标保持 22px */
  width: 44px;
  height: 44px;
  flex: none;
  touch-action: manipulation;
}

.add-btn {
  /* 与麦克风/表情按钮同热区，保证三者水平对齐 */
  width: 44px;
  height: 44px;
}

.send-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  flex-shrink: 0;
  height: 44px;
  padding: 0 16px;
  border-radius: 22px;
  background: var(--gradient-primary, linear-gradient(135deg, #667eea, #764ba2));
  color: #fff;
  font-size: var(--font-base);
  cursor: pointer;
  display: flex;
  align-items: center;
  touch-action: manipulation;
}

.input-wrapper {
  flex: 1;
  min-width: 0;
}

.text-input {
  width: 100%;
  /* 输入热区 44px */
  height: 44px;
  border: none;
  background: var(--surface-sunken, #f2f3f7);
  padding: 0 14px;
  border-radius: 22px;
  font-size: var(--font-base);
  outline: none;
}

.voice-input {
  width: 100%;
  padding: 10px;
  text-align: center;
  background: var(--surface-sunken, #f2f3f7);
  border-radius: 20px;
}

.record-indicator {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.record-indicator.recording {
  color: var(--color-danger);
}

.record-text {
  font-size: var(--font-base);
}

.record-time {
  font-size: 14px;
  font-weight: bold;
}

.emoji-panel {
  background: var(--surface, #fff);
  border-top: 1px solid var(--divider);
  max-height: 280px;
  overflow-y: auto;
}

.emoji-tabs {
  display: flex;
  border-bottom: 1px solid var(--divider);
}

.emoji-tabs .tab {
  flex: 1;
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.emoji-tabs .tab.active {
  color: var(--color-primary);
  border-bottom: 2px solid var(--color-primary);
}

.emoji-content {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 12px;
  padding: 16px;
}

.emoji-item {
  font-size: 28px;
  text-align: center;
  cursor: pointer;
}

.add-panel-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  /* bottom 由内联样式按输入栏实际高度设置（让出输入栏，保持「+」可点）；App 端回退为 0 */
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0;
  box-sizing: border-box;
  overflow: hidden;
  z-index: 1100;
}

/* 与「发送图片」面板保持一致的底部弹层样式：整宽、贴底、顶部圆角、安全区留白 */
.add-panel {
  width: 100%;
  height: 400px;
  max-height: 100%;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  align-content: center;
  gap: 20px;
  overflow-y: auto;
}

/* 语音/视频通话确认弹层：底部抽屉，风格与「+」面板一致 */
.call-confirm {
  width: 100%;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
}

.call-confirm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
}

.call-confirm-title {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
}

.call-confirm-close {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 关闭按钮热区 44×44 */
  width: 44px;
  height: 44px;
  margin: -12px -10px -12px 0;
  color: var(--text-muted);
  cursor: pointer;
  touch-action: manipulation;
}

.call-confirm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider, #f0f0f0);
}

.call-confirm-label {
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

.call-confirm-value {
  font-size: var(--font-md);
  color: var(--text-primary);
}

.call-confirm-value.price {
  color: var(--primary, #ff5b5b);
  font-weight: 600;
}

.call-confirm-tip {
  display: block;
  padding: 12px 0 16px;
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.call-confirm-footer {
  display: flex;
  gap: 10px;
}

.call-confirm-btn {
  flex: 1;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  font-size: var(--font-lg);
  font-weight: 600;
  cursor: pointer;
}

.call-confirm-btn.cancel {
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
}

.call-confirm-btn.confirm {
  color: #fff;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.call-confirm-btn:active {
  opacity: 0.7;
}

/* 从底部滑入 / 滑出，遮罩淡入淡出 */
.add-sheet-enter-active,
.add-sheet-leave-active {
  transition: opacity 0.2s ease;
}

.add-sheet-enter-active .add-panel,
.add-sheet-leave-active .add-panel,
.add-sheet-enter-active .call-confirm,
.add-sheet-leave-active .call-confirm {
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.add-sheet-enter-from,
.add-sheet-leave-to {
  opacity: 0;
}

.add-sheet-enter-from .add-panel,
.add-sheet-leave-to .add-panel,
.add-sheet-enter-from .call-confirm,
.add-sheet-leave-to .call-confirm {
  transform: translateY(100%);
}

.add-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
}

.add-price {
  font-size: 12px;
  color: #e6a23c;
  font-weight: 500;
}

/* ===== 媒体气泡：上传进度 / 阅后即焚标记 / 付费遮罩 ===== */
.media-wrap {
  position: relative;
  display: inline-block;
  max-width: 100%;
}

/* 阅后即焚：接收方气泡右上角的标记（仅提示，不挡住内容） */
.media-burn-flag {
  position: absolute;
  right: 6px;
  top: 6px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 6px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.5);
  color: #ffb1b1;
  font-size: 12px;
}

/* 付费查看：发送方气泡上的「待支付 / 已解锁」状态 */
.media-paid-flag {
  position: absolute;
  right: 6px;
  top: 6px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 6px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.5);
  color: #ffd58a;
  font-size: 12px;
}

.media-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 6px 8px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0));
  display: flex;
  align-items: center;
  gap: 6px;
}

.media-progress-bar {
  flex: 1;
  height: 3px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.35);
  overflow: hidden;
}

.media-progress-inner {
  height: 100%;
  background: var(--surface, #fff);
  transition: width 0.15s linear;
}

.media-progress-text {
  font-size: 12px;
  color: #fff;
  min-width: 32px;
  text-align: right;
}

/* 阅后即焚已焚毁占位：发送方看到「已查看」，接收方看到「已焚毁」 */
.burn-done {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 14px 16px;
  border-radius: 10px;
  background: rgba(255, 107, 107, 0.08);
  color: var(--color-price);
  font-size: 13px;
}

/* 付费未解锁遮罩：只露价格与解锁入口 */
.media-lock {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 150px;
  padding: 20px 18px;
  border-radius: 10px;
  background: linear-gradient(135deg, #2b2b34, #43434f);
  color: #ffd58a;
}

.media-lock-price {
  font-size: 14px;
  font-weight: 600;
}

.media-lock-tip {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

.more-menu {
  /* 底部动作面板：父级 .modal 是全屏 fixed 遮罩，这里不能再相对遮罩 absolute 定位，
     否则 bottom:100% 会把整块菜单推到视口上方（点击「更多」只看到遮罩） */
  width: 100%;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.08);
  padding: 8px 0 calc(8px + env(safe-area-inset-bottom, 0px));
  animation: more-menu-in 0.18s ease-out;
}

@keyframes more-menu-in {
  from {
    transform: translateY(12px);
    opacity: 0.6;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.more-menu .menu-item {
  padding: 15px 24px;
  text-align: center;
  font-size: 16px;
  color: var(--text-primary);
  cursor: pointer;
  transition: background-color 0.2s;
  /* 覆盖 global.css 桌面端 .menu-item 的圆角与 12px 间距，动作面板要保持整块连通 */
  margin-bottom: 0 !important;
  border-radius: 0 !important;
}

.more-menu .menu-item + .menu-item {
  border-top: 1px solid var(--divider);
}

.more-menu .menu-item:hover {
  background-color: var(--surface-sunken, #f7f7fa);
}

.more-menu .menu-item.cancel {
  margin-top: 8px;
  color: var(--text-muted);
  border-top: 1px solid var(--divider);
}

.context-menu {
  position: fixed;
  background: var(--surface, #fff);
  border-radius: 8px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.15);
  padding: 8px 0;
  min-width: 160px;
  z-index: 1000;
}

.context-item {
  padding: 10px 20px;
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
  transition: background-color 0.2s;
}

.context-item:hover {
  background-color: var(--surface-sunken, #f2f3f7);
}

.context-item.cancel {
  color: var(--text-muted);
  border-top: 1px solid var(--divider);
  margin-top: 8px;
}

.image-preview {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.image-preview .preview-img {
  max-width: 90%;
  max-height: 90%;
  object-fit: contain;
}

.image-preview .close-btn {
  position: absolute;
  top: 20px;
  right: 20px;
  color: white;
  cursor: pointer;
}

.video-msg {
  position: relative;
  max-width: 200px;
  border-radius: 8px;
  overflow: hidden;
}

.video-thumbnail {
  width: 100%;
  display: block;
  background: #000;
}

/* H5 下 <video> 被编译成 uni-video 组件：其遮罩层/控制条/全屏按钮会盖住首帧，
   缩略图场景全部隐藏并禁用指针事件，让点击冒泡到 .video-msg 的预览逻辑 */
.video-msg :deep(.uni-video-cover),
.video-msg :deep(.uni-video-bar),
.video-msg :deep(.uni-video-fullscreen),
.video-msg :deep(.uni-video-danmu-button),
.video-msg :deep(.uni-video-toast) {
  display: none !important;
}

.video-msg :deep(.uni-video) {
  pointer-events: none;
}

/* App 端没有真实缩略图：用固定尺寸深色占位保持气泡大小，播放图标与时长仍叠在上面 */
.video-thumbnail-placeholder {
  width: 200px;
  height: 150px;
  background: #2b2b2b;
}

.video-play-icon {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: #fff;
  background: rgba(0,0,0,0.5);
  border-radius: 50%;
  padding: 8px;
}

.video-duration {
  position: absolute;
  bottom: 4px;
  right: 4px;
  background: rgba(0,0,0,0.7);
  color: white;
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 4px;
}

.video-preview {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.video-preview video {
  max-width: 90%;
  max-height: 90%;
}

.video-preview .close-btn {
  position: absolute;
  top: 20px;
  right: 20px;
  color: white;
  cursor: pointer;
}

.location-msg {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px;
  min-width: 170px;
}

.location-map {
  width: 54px;
  height: 54px;
  border-radius: 12px;
  background: rgba(0, 0, 0, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.message.own .location-map {
  background: rgba(255, 255, 255, 0.2);
}

.location-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.location-title {
  font-size: var(--font-lg);
  font-weight: 600;
  line-height: 1.3;
}

.location-address {
  font-size: 13px;
  line-height: 1.45;
  opacity: 0.85;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-all;
}

.gift-msg {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: linear-gradient(135deg, #ffd70022 0%, #ff8c0022 100%);
  border-radius: 12px;
}

.gift-msg-luxury {
  background: linear-gradient(135deg, #ffd70044 0%, #ff450044 100%);
  border: 1px solid rgba(255, 215, 0, 0.5);
  box-shadow: 0 0 8px rgba(255, 215, 0, 0.3);
}

.gift-msg-badge {
  font-size: 12px;
  color: #fff;
  background: linear-gradient(135deg, #ffd700, #ff9d00);
  padding: 1px 6px;
  border-radius: 8px;
  font-weight: bold;
}

.gift-icon {
  font-size: 24px;
  line-height: 1;
}

.gift-icon-img {
  width: 24px;
  height: 24px;
  object-fit: contain;
  border-radius: 4px;
  flex-shrink: 0;
  vertical-align: middle;
}

.gift-content {
  font-size: 14px;
}

.gift-effect-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  overflow: hidden;
}

.gift-effect-content {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: effectPop 0.5s ease-out;
}

.effect-rays {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 260px;
  height: 260px;
  transform: translate(-50%, -50%);
  background: conic-gradient(from 0deg, rgba(255, 215, 0, 0.35) 0deg, transparent 20deg, rgba(255, 215, 0, 0.35) 40deg, transparent 60deg, rgba(255, 215, 0, 0.35) 80deg, transparent 100deg, rgba(255, 215, 0, 0.35) 120deg, transparent 140deg, rgba(255, 215, 0, 0.35) 160deg, transparent 180deg, rgba(255, 215, 0, 0.35) 200deg, transparent 220deg, rgba(255, 215, 0, 0.35) 240deg, transparent 260deg, rgba(255, 215, 0, 0.35) 280deg, transparent 300deg, rgba(255, 215, 0, 0.35) 320deg, transparent 340deg);
  border-radius: 50%;
  animation: raysSpin 3s linear infinite;
}

.effect-icon {
  position: relative;
  width: 120px;
  height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 90px;
  z-index: 2;
  animation: effectBounce 0.8s ease-in-out infinite;
  filter: drop-shadow(0 0 20px rgba(255, 215, 0, 0.8));
}

/* 迁移清理（T-9）：旧 .effect-icon img 规则已随 img→image 迁移失效，元素尺寸由内联 160px 接管 */

.effect-icon .effect-video {
  width: 240px;
  height: 240px;
  object-fit: contain;
  border-radius: 12px;
  box-shadow: 0 0 40px rgba(255, 215, 0, 0.5);
}

.effect-title {
  z-index: 2;
  margin-top: 12px;
  font-size: 16px;
  font-weight: bold;
  color: #ffd700;
  letter-spacing: 4px;
  text-shadow: 0 0 12px rgba(255, 215, 0, 0.8);
}

.effect-name {
  z-index: 2;
  margin-top: 8px;
  font-size: 22px;
  font-weight: bold;
  color: #fff;
}

.effect-count {
  z-index: 2;
  margin-top: 6px;
  font-size: 30px;
  font-weight: bold;
  color: #ffd700;
  text-shadow: 0 0 16px rgba(255, 215, 0, 0.8);
}

.effect-particles {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
}

.particle {
  position: absolute;
  bottom: 30%;
  animation: particleUp 2.4s ease-in infinite;
  opacity: 0;
}

@keyframes effectPop {
  0% { transform: scale(0.3); opacity: 0; }
  60% { transform: scale(1.1); }
  100% { transform: scale(1); opacity: 1; }
}

@keyframes effectBounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-14px); }
}

@keyframes raysSpin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}

@keyframes particleUp {
  0% { transform: translateY(0) scale(0.6); opacity: 0; }
  15% { opacity: 1; }
  100% { transform: translateY(-320px) scale(1.2); opacity: 0; }
}

.redpacket-msg {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  background: linear-gradient(135deg, #d62929 0%, #ff6b6b 100%);
  border-radius: 12px;
  min-width: 180px;
  cursor: pointer;
  transition: transform 0.15s ease, opacity 0.2s ease;
}

.redpacket-msg:active {
  transform: scale(0.97);
}

/* C-1：领取后/失效后的视觉状态，避免用户误以为还能反复点 */
.redpacket-msg.opened {
  opacity: 0.72;
}

.redpacket-msg.expired {
  background: linear-gradient(135deg, #8e8e8e 0%, #b5b5b5 100%);
}

.redpacket-status {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.92);
}

.redpacket-status.tap {
  text-decoration: underline;
}

.redpacket-icon {
  animation: bounce 1s infinite;
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}

.redpacket-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.redpacket-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: #fff;
}

.redpacket-info {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
}

.location-modal {
  width: 100%;
  max-width: 100%;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  overflow: hidden;
}




.location-body {
  padding: 20px;
}

/* 按需求隐藏：位置弹窗只保留省/市/区/镇/街道级联选择。
   搜索框另被转发弹窗 .forward-search 复用，故隐藏其父容器 .location-search 而非 .search-input；
   .current-location 需两级选择器提权，否则被后方同级的 display:flex 覆盖 */
.location-search,
.location-body .current-location {
  display: none;
}

.location-search {
  margin-bottom: 16px;
}

.search-input {
  width: 100%;
  padding: 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  box-sizing: border-box;
}

.location-picker {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.picker-row {
  display: flex;
}

.location-select {
  flex: 1;
  padding: 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  background: var(--surface, #fff);
}

/* App 端 uni picker 在 flex 行里需要显式占满宽度，否则触发区按文字宽度收缩 */
.picker-fill {
  flex: 1;
}

/* App 端 uni picker 触发区：沿用 .location-select 外观，文字需垂直居中 */
.app-picker-value {
  display: flex;
  align-items: center;
  color: var(--text-primary);
  box-sizing: border-box;
}

.app-picker-value.placeholder {
  color: var(--text-muted);
}

.current-location {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 16px;
  padding: 12px;
  background: var(--gradient-primary);
  color: white;
  border-radius: 8px;
  cursor: pointer;
}

/* 底部操作条由 CenterModal 的 #footer 插槽排版，这里只留按钮本身 */
.modal-btn {
  flex: 1;
  height: 44px;
  /* uni-button 默认 line-height 约 2.56em 且带左右 padding，固定高度下文字被顶到上沿；
     改为 flex 居中 + 单倍行高、清掉 padding，文字才会垂直居中 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  font-size: var(--font-lg);
  font-weight: 600;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.modal-btn.cancel {
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
}

.modal-btn.confirm {
  color: #fff;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.modal-btn:active {
  opacity: 0.7;
}

.modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1000;
}

/* 「选择位置」抽屉不压暗背景，仅保留一层透明遮罩用于点击空白关闭 */
.modal-overlay.location-overlay {
  background: transparent;
}

.forward-search {
  margin-bottom: var(--space-sm);
}

.forward-search .search-input {
  width: 100%;
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-radius: 25px;
  font-size: 14px;
  box-sizing: border-box;
}

.forward-list {
  padding: 8px;
}

.forward-item {
  display: flex;
  align-items: center;
  padding: 12px;
  border-radius: 12px;
  cursor: pointer;
  transition: background 0.2s;
}

.forward-item:hover {
  background: var(--surface-sunken, #f2f3f7);
}

.forward-avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  margin-right: 14px;
  object-fit: cover;
}

.forward-info {
  flex: 1;
}

.forward-name {
  display: block;
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
  margin-bottom: 4px;
}

.forward-status {
  font-size: 12px;
  color: var(--color-online);
}

.forward-status.offline {
  color: var(--text-muted);
}

/* 容器由 CenterModal 提供（show-header=false 时只剩内容区） */
.confirm-dialog-body {
  font-size: var(--font-lg);
  color: var(--text-primary);
  margin-bottom: var(--space-md);
  line-height: 1.6;
  text-align: center;
}

.confirm-dialog-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.confirm-dialog-actions button {
  flex: 1;
  padding: 10px 0;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  border: none;
  cursor: pointer;
  transition: opacity 0.2s;
}

.confirm-dialog-actions button:active {
  opacity: 0.7;
}

.confirm-dialog-actions .cancel-btn {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

.confirm-dialog-actions .confirm-btn {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

/* PC 端与 /preferred 等 PageLayout 页面尺寸完全对齐：同宽居中、导航栏等高 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .chat-room {
    /* 桌面端 uni-app 壳固定 1200px，height:100dvh 只会等于浏览器视口高度（≈860px），
       导致聊天内容区底部出现空洞、输入栏悬空在中间。用 100% 填满父壳。 */
    height: 100%;
  }

  .header {
    /* 聊天抬头包含头像与在线状态；桌面统一为紧凑 68px */
    min-height: 68px;
    padding: 0 20px;
  }
}
/* #endif */
</style>
