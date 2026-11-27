---
name: snap
description: >-
  Use this skill when the user invokes /snap or asks to attach, inspect, or
  screenshot the previous desktop application window or any currently open
  Windows application window.
---

# 附加桌面应用实时截图 (`/snap`)

当用户调用 `/snap` 或要求查看/附加「上一页应用」或某个桌面软件界面时：

1. **直接抓取上一页应用或指定应用（默认推荐）**
   - 调用 MCP 工具 `capture_app_window`：
     - 如果用户没指定具体软件名（例如只说了 `/snap`、“看下上一个应用”、“附加刚才的页面”），**不传参数**直接调用 `capture_app_window()`，它会自动识别用户切回 Antigravity 前的上一页窗口并实时截图返回图像。
     - 如果用户指定了应用名称（例如 `/snap Chrome`、“看下微信/Figma 窗口”），传入 `appName` 参数调用 `capture_app_window(appName="...")`。
2. **查看有哪些打开的应用窗口**
   - 如果用户想先看窗口列表或目标窗口不确定，调用 `list_app_windows()`。
3. **打开可视化预览选择面板**
   - 如果用户明确要求打开图形预览卡片/面板来手动挑选并附加窗口，调用 `open_app_picker()`，它会在侧边栏打开「附加应用」实时预览界面。
