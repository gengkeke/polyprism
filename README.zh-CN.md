# Polyprism（多棱镜）

> **One prism, every harness.**  
> 面向 AI 原生开发工具的跨宿主视觉皮肤引擎——一套语义化设计语言，原生适配 Antigravity、DeepSeek Harness 及更多工具。

[English](README.md)

## 项目定位

Polyprism 将**语义化设计 Token（`theme.json`）**与**宿主特定的 CSS 变量映射及 DOM 适配层（`hosts/<host>/`）**彻底解耦。主题资产只需定义一次，即可编译为对应宿主的原生 CSS 变量、防首帧闪白脚本及 Shadow DOM 穿透样式。

### 目录结构

```text
polyprism/
├── core/               # 零构建纯 Node ESM 引擎（Schema、WCAG 校验、编译器、CDP、注入器）
├── hosts/
│   └── antigravity/    # Antigravity 宿主适配器、真实变量映射表与选择器补丁
├── themes/             # 内置原创主题（Ink、Youlin 幽林、Caomo 草墨、Frost）
├── assets/wallpapers/  # 内置 MIT 授权静态图与循环视频壁纸资产
├── user/               # 用户配置、标记块样式、探针报告（Git 忽略，升级保留）
├── cli/                # CLI 子命令（probe 等）
├── skills/polyprism/   # Antigravity 插件 Skill 契约
├── plugin.json         # Antigravity 插件清单
└── install.mjs         # 统一生命周期与主题 CLI（Node >= 22）
```

## 快速开始（Phase 2）

需要 **Node.js >= 22**（零第三方运行时依赖）。

```bash
# 1. 环境体检：检查 Antigravity 路径、各平台启动器参数、共存插件与调试端口
node install.mjs doctor

# 2. 安装并应用主题（Windows .lnk / Linux .desktop 逐字节备份；macOS 创建非侵入 .app 包装器）
node install.mjs install --theme ink --optical prism --backdrop gemini --beam always --motion subtle

# 若当前窗口未开启调试端口，可平滑重启以激活 --remote-debugging-port=0
node install.mjs relaunch

# 3. 切换主题、动态背景（双子座/极光/星轨/光波）、输入框流光、动效强度，或导入 VS Code 主题
node install.mjs theme list
node install.mjs theme check
node install.mjs theme use youlin
node install.mjs theme backdrop gemini
node install.mjs theme beam always
node install.mjs theme wallpaper image      # 支持 image（静图）| video（动态循环）| off | custom --file <路径>
node install.mjs media fetch gemini         # 可选：按需原样拉取 Gemini/DeepSeek/Claude/Codex 动画包（CC BY-NC-ND 4.0，仅存于本地 user/）
node install.mjs theme wallpaper video --pack gemini --opacity 0.42
node install.mjs theme boot on --pack gemini # 可选：启用全屏开机动画（支持 `theme boot replay` 立即重播）
node install.mjs theme home on              # 新对话空白页增强（动态问候 + 快捷提示词卡片）
node install.mjs theme locale zh-CN         # Antigravity 原生界面无损汉化（zh-CN | en，支持 user/i18n.override.json 热覆盖）
node install.mjs theme motion expressive
node install.mjs theme import ./my-vscode-theme.jsonc --save

# 4. 启动轻量后台自动重连守护进程或本地 Theme Studio 控制面板
node install.mjs daemon start
node install.mjs daemon status
node install.mjs studio --watch

# 5. 校验、安全模式排障、快照升级/回滚与无损卸载
node install.mjs verify
node install.mjs verify --safe-mode
node install.mjs upgrade
node install.mjs rollback --list
node install.mjs uninstall
```

## 内置原创主题

| ID | 名称 | 外观 | 风格 |
|---|---|---|---|
| `ink` | Ink 双子玄紫 | 深色 | Antigravity Gemini 紫罗兰黑曜石 + 紫蓝青棱镜高光玻璃边 |
| `youlin` | Youlin 幽林 | 深色 | 深邃松烟炭黑 + 雾银文本 + 翠玉焦散光晕 |
| `caomo` | Caomo 草墨 | 浅色 | 石灰宣纸矿物浅底 + 墨石深字 + 草木森绿强调色 |
| `frost` | Frost 冰霜紫晶 | 浅色 | 清冷日光紫晶玻璃 + 深板岩文本 + Gemini 皇家紫强调色 |

## 安全与合规红线

Polyprism 严格定位为本地视觉主题引擎，**坚决不做**以下行为：

- 不修改 `app.asar` 或客户端二进制文件（保留代码签名，升级不丢失）。
- 不拦截、代理或篡改任何网络请求。
- 不读取、存储或上传用户凭据、Token 或对话内容。
- 不绕过配额、限流或任何权限校验。
- 不代用户自动发送消息或触发 Agent 操作。

## 灵感来源与致谢

本项目为独立开发的 MIT 开源实现，架构设计与工程实践参考了社区多个优秀项目：

- `chuanban-antigravity-theme-patch` — `core/` 与 `user/` 分层、生命周期 CLI、标记块共存与合规红线。
- `antigravity-theme-studio` — 防首帧闪白注入、WCAG 对比度校验与原生深浅色自动让步思路。
- `obsidian-prism` — 光学质感、动效上限与子 iframe 主题变量同步思路。
- `agy-powertools` — 输入框流动棱镜光束（border-beam）与侧栏微光灵感（MIT）。
- `antigravity-plus` — 深层 Shadow DOM 穿透对聊天回复区完整换肤的启发。
- `D3Ext/aesthetic-wallpapers` & `mantoufan/yzhanBG` — 内置 MIT 授权静态星空图与森林雨景循环视频壁纸资产（详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
- `wynneceles/ai-boot-animations` — 可选按需拉取的开机动画与循环壁纸包（`gemini` / `deepseek` / `claude` / `codex`），遵守上游 CC BY-NC-ND 4.0 原样下载至本地 `user/media/packs/` 并通过本地回环服务流畅串流。

## 开源协议

[MIT](LICENSE)
