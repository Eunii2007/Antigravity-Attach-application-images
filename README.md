# 附加应用实时图 (`app-snap`)

一个适用于 **Google Antigravity**（Windows）的开源插件，实现类似 Codex「附加应用」的体验：自动追踪切回 Antigravity 前的**上一页桌面应用窗口**，提供实时 2K 无损预览卡片、**双击全屏 Excalidraw 风格画笔标注**，以及 `/snap` 快捷抓图。

## 核心功能

- **上一页应用自动追踪**：基于 Win32 Z-order 与 DWM 边界过滤，自动识别切回 Antigravity 前最后使用的应用窗口。
- **2K 原生无损抓图（最高 2560px）**：内嵌 `PerMonitorV2` DPI 清单，使用 `PrintWindow (PW_RENDERFULLCONTENT)` 在不切出 Antigravity 的前提下抓取未最小化窗口。
- **自适应窗口比例**：自动兼容横屏、超宽屏、方形与竖屏应用窗口，不裁剪画面。
- **双击放大 + Excalidraw 风格画笔标注**：
  - 双击预览图进入全屏画板，支持滚轮缩放（15%–600%）、`1:1` 原图切换与 `空格 + 拖拽` 平移。
  - 工具栏：`H` 抓手、`1` 画笔、`2` 荧光笔、`3` 箭头、`4` 矩形、`5` 椭圆、`6` 文字、`7` 对象级橡皮擦。
  - 支持 8 色预设、4 档线宽、手绘风开关、撤销（`Ctrl+Z`）/ 重做（`Ctrl+Y`）。
  - 保存后按原图分辨率 1:1 合成高清 PNG，一键 **「附加到任务栏」** 或 **「复制标注图 (贴到侧边栏)」**（`Ctrl+V` 直接粘贴到任意对话输入框）。
- **一键复制 2K 原图到剪贴板**：主卡片与标注画板均支持复制 PNG 原图到 Windows 剪贴板，点进任意聊天框 `Ctrl+V` 即可粘贴。
- **`/snap` 快捷指令**：在对话中输入 `/snap` 或 `/snap <应用名>`，让模型直接获取指定或上一页应用的实时画面。

---

## 环境要求

- **操作系统**：Windows 10 / Windows 11
- **Node.js**：>= 20.0
- **C# 编译器**：Windows 自带 `.NET Framework 4.x csc.exe`（无需额外安装 Visual Studio）

---

## 安装与使用

### 1. 克隆并一键构建安装

```powershell
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
npm install
npm run install-plugin
```

`npm run install-plugin` 会自动完成：
1. 编译 `native/WinSnap.cs`（带 `PerMonitorV2` 清单）到 `bin/win-snap.exe`
2. 打包单文件前端 UI `dist/panel.html` 与 MCP 服务 `dist/server.mjs`
3. 安装插件到 `%USERPROFILE%\.gemini\config\plugins\app-snap\`

### 2. 在 Antigravity 中打开

1. 重启或刷新 Antigravity（确保加载 `app-snap` 插件及 `app_snap` MCP 服务）。
2. 点击 **右侧辅助面板 `+` 菜单** 或 **左侧边栏**，选择 **「附加应用」**。
3. 预览卡片默认选中上一页应用：
   - 直接点击 **「附加到任务栏」** 挂载到下一条消息上下文；
   - 或点击 **「复制图片 (贴到侧边栏)」**，在任意聊天框按 `Ctrl+V` 粘贴；
   - 或 **双击预览图** 进行圈画标注后再保存附加或复制。
4. 也可以直接在聊天中输入 `/snap` 或 `/snap Chrome` 抓图。

---

## 目录结构

```text
├── native/
│   ├── WinSnap.cs           # Win32 窗口枚举、图标提取与 2K 无损抓图 CLI
│   └── win-snap.manifest    # PerMonitorV2 高分屏 DPI 清单
├── src/
│   ├── server.ts            # MCP Server + MCP App 资源与工具注册
│   └── ui/
│       ├── template.html    # 面板样式与骨架
│       ├── app.ts           # 窗口列表、高清预览与任务栏上下文挂载
│       └── annotator.ts     # Excalidraw 风格缩放画板与矢量标注器
├── plugin/
│   ├── plugin.json          # Antigravity 插件清单
│   ├── mcp_config.json      # MCP Server 启动配置
│   ├── assets/logo.svg      # 插件图标
│   └── skills/snap/SKILL.md # /snap 技能说明
├── scripts/
│   ├── build-native.ps1     # 编译 win-snap.exe
│   ├── build-ui.mjs         # 打包单文件 panel.html
│   ├── build-server.mjs     # 打包 server.mjs
│   └── install-plugin.ps1   # 一键构建并安装到本机插件目录
└── package.json
```

---

## 已知限制

- 若目标应用窗口已被最小化到任务栏，Windows 会暂停绘制其画面，抓图前需先还原窗口。
- 仅支持 Windows 桌面端（依赖 Win32 `PrintWindow` 与 DWM API）。

## License

[MIT](./LICENSE)
