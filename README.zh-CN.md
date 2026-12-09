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
├── themes/             # 内置原创主题（Ink、Ember、Frost、Sand）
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
node install.mjs install --theme ink --motion subtle

# 若当前窗口未开启调试端口，可平滑重启以激活 --remote-debugging-port=0
node install.mjs relaunch

# 3. 切换主题、调整动效强度、或一键导入 VS Code 主题（自动修复 WCAG AA 对比度）
node install.mjs theme list
node install.mjs theme check
node install.mjs theme use ember
node install.mjs theme motion expressive
node install.mjs theme import ./my-vscode-theme.jsonc --save

# 4. 启动本地回环 Theme Studio 控制面板（含热监听）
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
| `ink` | Ink | 深色 | 深邃墨蓝底色 + 银白文本 + 棱镜青靛强调色 |
| `ember` | Ember | 深色 | 暖调浓缩炭黑 + 奶油文本 + 琥珀赤陶强调色 |
| `frost` | Frost | 浅色 | 清冷瓷白底色 + 深板岩文本 + 钴蓝强调色 |
| `sand` | Sand | 浅色 | 温润宣纸浅沙 + 墨棕文本 + 森绿赭石强调色 |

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
- `antigravity-plus` — 深层 Shadow DOM 穿透对聊天回复区完整换肤的启发。

## 开源协议

[MIT](LICENSE)
