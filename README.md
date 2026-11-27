# 附加应用实时图 (`app-snap`)

<p align="center">
  <img src="./plugin/assets/logo.svg" width="84" height="84" alt="app-snap logo" />
</p>

<p align="center">
  <strong>适用于 Google Antigravity（Windows）的桌面窗口实时抓图与画笔标注插件</strong><br/>
  自动追踪「上一页应用」 · 2K 无损抓图 · 双击 Excalidraw 风格标注 · 一键附加到任务栏或剪贴板
</p>

---

## 为什么做这个插件？

在 **Codex** 中，点击 `+` 菜单可以直接看到正在运行的桌面软件并附加实时窗口画面；而在 **Antigravity** 中，原生仅支持文件、终端、网页浏览器或手动截图。  
**`app-snap`** 通过 **Win32 原生窗口抓取 + MCP Server + MCP App 交互面板 + `/snap` 技能**，把这套体验完整带到 Antigravity 中：

- **自动识别上一页应用**：切回 Antigravity 后，自动定位你刚切走前的上一个活动软件窗口（即使被 Antigravity 遮挡也能抓取）。
- **2K 原生无损画质**：内嵌 `PerMonitorV2` 高分屏清单，支持最高 `2560px` 宽无损 PNG 预览与抓图（2K/1080p 窗口按 `1:1` 原生像素采集，不压缩糊图）。
- **全比例自适应**：自动适配横屏、超宽屏、方形及竖屏窗口，完整显示不裁剪。
- **双击放大 + Excalidraw 风格标注**：随时圈重点、拉箭头、写文字，保存后按原图分辨率 1:1 合成。
- **两种丝滑发送方式**：支持一键 **「附加到任务栏」**，也支持一键 **「复制图片 (贴到侧边栏)」** 后在任意聊天框 `Ctrl+V` 粘贴。

---

## 环境要求

| 项目 | 要求 |
| :--- | :--- |
| **操作系统** | Windows 10 / Windows 11（64 位） |
| **Node.js** | `>= 20.0`（[官网下载](https://nodejs.org/)） |
| **C# 编译器** | 系统自带 `.NET Framework 4.x csc.exe`（Windows 10/11 默认内置，无需安装 Visual Studio） |
| **宿主应用** | Google Antigravity（支持 Plugin & MCP Apps） |

---

## 快速安装（3 步上手）

在任意目录打开 **PowerShell**，依次运行以下命令：

```powershell
# 1. 克隆仓库
git clone https://github.com/Eunii2007/Antigravity-Attach-application-images.git
cd Antigravity-Attach-application-images

# 2. 安装依赖
npm install

# 3. 一键编译并安装到 Antigravity 插件目录
npm run install-plugin
```

执行 `npm run install-plugin` 后，脚本会自动完成：
1. 调用系统自带 `csc.exe` 编译 `native/WinSnap.cs` → `bin/win-snap.exe`
2. 打包单文件交互面板 `dist/panel.html` 与 MCP 服务 `dist/server.mjs`
3. 将完整插件安装到 `%USERPROFILE%\.gemini\config\plugins\app-snap\`

> **提示**：安装完成后，重启 Antigravity（或在设置 → Customizations / MCP Servers 中刷新插件），即可在界面中看到 **「附加应用」**。

---


## 注意事项！！！！！！！！！
使用时必须保证你要抓取的应用处于后台！！！！ 
一定一定一定不能最小化！！！！！否则会报错！！！！


## 使用指南

### 方式一：图形面板（最接近 Codex 体验）

1. 在 Antigravity 中打开 **右侧辅助面板的 `+` 菜单**（或 **左侧边栏**），点击 **「附加应用」**。
2. 面板顶部默认自动选中你的 **上一页应用（自动追踪）**，并在下方列出当前所有打开的桌面窗口，点击任意窗口即可切换目标。
3. 你可以：
   - 点击 **「附加到任务栏」**：把最新 2K 截图作为上下文挂载到你下一条发送的任务消息中（支持点击「取消附加」撤回）。
   - 点击 **「复制图片 (贴到侧边栏)」**：直接把 2K PNG 原图写入 Windows 剪贴板，点进任意对话输入框按 **`Ctrl + V`** 即可像普通图片一样粘贴发送。
   - 点击右上角 **「实时刷新: 开/关」**：默认每 2.5 秒自动更新缩略图预览，也可随时点 **「刷新」** 手动更新。

---

### 方式二：双击图片放大 + Excalidraw 风格画笔标注

在主预览图上 **鼠标双击**，即可暂停后台刷新并全屏打开标注画板：

#### 画板工具与快捷键

| 快捷键 | 工具 | 说明 |
| :---: | :--- | :--- |
| `H` / `空格+拖拽` / `中键` | **抓手平移** | 放大后自由拖动画布位置 |
| `1` | **自由画笔** | 平滑曲线绘制，适合圈选局部区域 |
| `2` | **荧光笔** | 半透明宽笔触，高亮重点文字或按钮 |
| `3` | **箭头** | 经典标注箭头，精准指向 UI/Bug 位置 |
| `4` | **矩形** | 框选区域 |
| `5` | **椭圆** | 圈出区域 |
| `6` | **文字标注** | 点击画布输入中文/英文说明（`Ctrl+Enter` 或失焦确认，`Esc` 取消） |
| `7` | **橡皮擦** | 对象级擦除，点选或划过某条笔画即可整笔删除 |
| `Ctrl + Z` | **撤销** | 最多支持 60 步撤销 |
| `Ctrl + Y` / `Ctrl + Shift + Z` | **重做** | 恢复已撤销的标注 |
| `Esc` | **退出** | 关闭全屏标注画板 |

#### 视图缩放与风格设置
- **滚轮缩放**：以鼠标指针为中心无级缩放（`15%` ~ `600%`）。
- **左下角视图栏**：支持 `−`、`+`、点击百分比 **适应窗口**、以及 **`1:1`** 原图像素查看。
- **顶部样式栏**：提供 **8 种颜色预设**、**4 档线宽**，以及 **「手绘风」** 开关（模拟 Excalidraw 手绘质感线条）。
- **保存导出**：标注完成后点击底部：
  - **「保存标注并附加到任务栏」**：按原图 1:1 分辨率合成高清 PNG 并挂载到任务栏；
  - **「复制标注图 (贴到侧边栏)」**：将带标注的高清图写入剪贴板，直接 `Ctrl + V` 粘贴到对话。

---

### 方式三：对话快捷指令 `/snap`

无需打开侧边栏，直接在对话框里让 AI 主动抓取当前或指定窗口：

- 输入 `/snap` 或直接问：*“看下我上一个打开的应用界面”* → 自动抓取上一页活动窗口。
- 输入 `/snap Chrome` 或 *“抓取一下微信/Figma 窗口看看”* → 按进程名或窗口标题关键词模糊匹配并抓图。

---

## 暴露的 MCP 工具列表

| 工具名 | 可见性 | 作用 |
| :--- | :--- | :--- |
| `open_app_picker` | 模型 & 界面入口 | 在 `aux_pane` / `global` 打开「附加应用」预览面板 |
| `list_app_windows` | 模型可见 | 枚举当前 Windows 打开的桌面应用窗口列表并标出上一页应用 |
| `capture_app_window` | 模型可见 | 实时抓取上一页 / 指定 `hwnd` / 指定 `appName` 的 2K 窗口截图（或按 `captureId` 读取已标注截图） |
| `app_list_windows` | 仅面板内部 | 获取窗口列表与缩略图 |
| `app_preview_window` | 仅面板内部 | 获取选中窗口的高清 2K 无损 PNG 预览 |
| `app_prepare_attachment` | 仅面板内部 | 抓图并注册 `snap://capture/<id>.png` 上下文资源 |
| `app_save_annotated` | 仅面板内部 | 保存前端合成的标注 PNG 并注册资源 |
| `app_copy_image_to_clipboard` | 仅面板内部 | 将抓图或标注 PNG 写入 Windows 剪贴板 |

---

## 常见开发与排查命令

```powershell
# 仅重新编译 C# 原生抓图器 (bin/win-snap.exe)
npm run build:native

# 仅重新打包前端面板 (dist/panel.html)
npm run build:ui

# 仅重新打包 MCP 服务端 (dist/server.mjs)
npm run build:server

# 全量构建并覆盖安装到本机插件目录
npm run install-plugin
```

### 常见问题 (FAQ)

1. **为什么某个窗口显示「最小化」或抓不到画面？**  
   Windows 会暂停绘制最小化到任务栏的窗口。请先从任务栏把目标软件窗口还原（可以继续放在 Antigravity 后面遮挡没关系，不需要切到最前），再点「刷新」即可抓取。
2. **为什么建议优先用「复制图片 (贴到侧边栏)」或「附加到任务栏」？**  
   - **「附加到任务栏」** 会把资源链接自动带进下一轮上下文，模型收到消息后按需读取；
   - **「复制图片 (贴到侧边栏)」** 会直接写入系统剪贴板，按 `Ctrl + V` 贴进输入框后，图像会以原生图片附件形式直接随消息发给模型，几乎零延迟且兼容任意侧边栏会话。
3. **运行 `npm run install-plugin` 提示找不到 `node` 或权限不足？**  
   请确认已安装 Node.js 20+ 并将其加入 `PATH`；若 PowerShell 提示脚本执行策略限制，可运行：  
   `powershell -ExecutionPolicy Bypass -File scripts/install-plugin.ps1`

---

## 目录结构

```text
├── native/
│   ├── WinSnap.cs               # Win32 窗口枚举、图标提取、2K 抓图与剪贴板 CLI
│   └── win-snap.manifest        # PerMonitorV2 高分屏 DPI 清单
├── src/
│   ├── server.ts                # MCP Server 与 MCP App 资源/工具注册
│   └── ui/
│       ├── template.html        # 面板样式与 HTML 骨架
│       ├── app.ts               # 窗口列表、高清预览、剪贴板与上下文挂载
│       └── annotator.ts         # Excalidraw 风格缩放画板与矢量标注引擎
├── plugin/
│   ├── plugin.json              # Antigravity 插件元信息
│   ├── mcp_config.json          # MCP Server 启动配置
│   ├── assets/logo.svg          # 插件图标
│   └── skills/snap/SKILL.md     # /snap 技能提示词
├── scripts/
│   ├── build-native.ps1         # 编译 win-snap.exe
│   ├── build-ui.mjs             # 打包单文件 dist/panel.html
│   ├── build-server.mjs         # 打包 dist/server.mjs
│   └── install-plugin.ps1       # 一键构建并安装到本机插件目录
├── package.json
└── LICENSE
```

---

## License

本项目基于 [MIT License](./LICENSE) 开源，欢迎 Star、Issue 与 PR！
