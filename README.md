# CC-WX — 私有微信聊天记录移动端 App

> 基于 **React 18 + Vite + Capacitor 6** 构建的原生体验安卓客户端，采用 **Liquid Glass（浅色珍珠玻璃 + 深邃黑曜深色）** 视觉语言，连接任意自托管私有微信归档后端。

## 核心特性

### 1. 沉浸式手机端微信浏览体验
- **Liquid Glass 液态玻璃视觉**：浅色珍珠玻璃 / 深邃黑曜深色模式自适应、悬浮毛玻璃胶囊 Dock、弹簧滑动高亮与独立搜索球。
- **完整消息类型还原**：文本、图片灯箱缩放、倍速连播语音、视频、动画表情（GIF/WebP/JPEG）、真实头像、公众号折叠聚合、A–Z 通讯录（优先备注/昵称）。
- **富消息深度解析（v2.0.0）**：支持点击展开 **合并转发聊天记录** 全部嵌套子消息，支持查看转账备注/状态、红包与链接/小程序卡片详情。
- **朋友圈相册归档（v2.0.0）**：浏览与搜索历史朋友圈动态（支持「全部 / 只看我的」）、九宫格高清原图灯箱、点赞与评论、分享卡片。

### 2. 通用多服务器登录 & 双线路自动切换
- **通用登录界面**：支持任意自托管服务器（自动识别公网 HTTPS 域名或内网 IP），支持账号密码加密会话认证、记住登录、在线改密与随时退出切换服务器。
- **双线路智能回退**：可同时配置「内网地址 + 公网地址（如 Cloudflare Tunnel）」，在家或 VPN 下自动走内网秒开，出门自动无缝切公网直连。
- **原生 OTA 热更新**：内置 Capacitor 原生热更新插件（`HotUpdaterPlugin.java`），前端功能迭代免重装 APK，支持版本检测与一键回退内置兜底。

### 3. AI 智能实验室 & 知识库联动
- **AI 问聊天记录**：自然语言检索历史聊天，带 `[#N]` 原文证据引用，点击直达聊天上下文。
- **AI 群干货去水**：多技术/AI 群消息去水提纯、自动提取 GitHub 与外部链接。
- **专属记忆胶囊**：好友/亲密关系年度报告、照片墙、深夜记录、AI 纪念册与独立 HTML 导出。
- **个人数字镜像**：自我复盘画像、24 小时发言节律、季度关注话题演变与按个人口吻帮写回复。
- **隐私脱敏 & Obsidian 归档（v2.0.0）**：发送给外部模型及导出前自动打码手机号/身份证/银行卡/邮箱/验证码；一键导出带标准 YAML Frontmatter 的 Obsidian Markdown。
- **只读 MCP 接入说明（v2.0.0）**：支持将私有后端以标准 Streamable HTTP 只读 `/mcp` 接入各类 AI 编码助手。

## 项目结构

```text
CC-WX/
├── README.md
├── CHANGELOG.md
└── mobile-app/                 # 前端源码（React 18 + Vite + Capacitor 6）
    ├── src/
    │   ├── App.jsx             # 主框架、登录门禁、悬浮 Dock 与线路监听
    │   ├── api.js              # 双线路自动回退、会话认证与全部 REST API
    │   ├── hotUpdater.js       # 原生 OTA 热更新桥接
    │   ├── utils.js            # 时间/体积格式化、复制与文本清理
    │   ├── wechatEmoji.js      # 微信内置表情映射与引用清理
    │   ├── styles/wechat.css   # Liquid Glass 浅/深色设计系统
    │   └── components/
    │       ├── LoginView.jsx       # 通用服务器账号密码登录页
    │       ├── ChatListTab.jsx     # 会话列表与公众号折叠
    │       ├── ChatDetailView.jsx  # 聊天详情、合并转发弹窗、Obsidian 导出
    │       ├── ContactsTab.jsx     # A-Z 完整通讯录
    │       ├── DiscoverTab.jsx     # 发现页（朋友圈、AI 实验室、全局检索与统计）
    │       ├── MomentsView.jsx     # 朋友圈历史相册
    │       ├── AiViews.jsx         # 4 大 AI 能力界面
    │       ├── MeTab.jsx           # 个人中心、一键同步、双线路、AI 配置、MCP、OTA
    │       └── Avatar.jsx          # 真实头像与路由切换自动重载
    └── android/                # Capacitor 6 安卓原生工程（含 HotUpdaterPlugin.java）
```

## 快速构建前端

```bash
cd mobile-app
npm install
npm run dev       # 本地开发预览
npm run build     # 生产构建（输出到 dist/）
npx cap sync android
```

## 隐私与免责声明

- 本仓库仅包含前端客户端源码与版本迭代日志，**不含任何后端私有数据、密钥、账号凭据或服务器地址**。
- 所有数据均存储于用户自托管的私有服务器中，仅供个人合规备份与检索自身历史记录使用。
