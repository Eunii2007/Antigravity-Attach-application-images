import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { AnnotatorModal } from "./annotator";

interface WinItem {
  hwnd: number;
  pid: number;
  processName: string;
  title: string;
  width: number;
  height: number;
  isMinimized: boolean;
  isTopMost: boolean;
  isForeground: boolean;
  isSelf: boolean;
  zOrder: number;
  iconBase64: string;
  thumbBase64: string;
}

interface ListResult {
  previousHwnd: number | null;
  windows: WinItem[];
  error?: string;
}

interface PrepareResult {
  ok: boolean;
  captureId?: string;
  resourceUri?: string;
  filePath?: string;
  hwnd?: number;
  processName?: string;
  title?: string;
  width?: number;
  height?: number;
  capturedAt?: string;
  error?: string;
}

interface PreviewResult {
  ok: boolean;
  hwnd?: number;
  width?: number;
  height?: number;
  origWidth?: number;
  origHeight?: number;
  imageBase64?: string;
  error?: string;
}

const app = new App({ name: "AppSnap", version: "1.0.0" }, {});

let windows: WinItem[] = [];
let previousHwnd: number | null = null;
let selectedHwnd: number | null = null;
let autoRefresh = true;
let modalOpen = false;
let refreshTimer: number | null = null;
let loading = false;
let attachedInfo: { hwnd: number; title: string; processName: string; resourceUri: string; captureId?: string } | null = null;
let statusMessage = "";
const crispPreviewCache = new Map<number, { base64: string; width: number; height: number }>();
const annotatedPreviewCache = new Map<number, string>();
let previewReqSeq = 0;

const heroContainer = document.getElementById("hero-container")!;
const listContainer = document.getElementById("list-container")!;
const winCountEl = document.getElementById("win-count")!;
const btnRefresh = document.getElementById("btn-refresh") as HTMLButtonElement;
const btnAuto = document.getElementById("btn-auto") as HTMLButtonElement;
const liveDot = document.getElementById("live-dot")!;

const annotator = new AnnotatorModal({
  onAttachAnnotated: async (pngBase64, width, height, copyToClipboard) => {
    const win = getSelectedWindow();
    if (!win) return;
    if (copyToClipboard) {
      annotatedPreviewCache.set(win.hwnd, pngBase64);
      await handleCopyToClipboard(win);
      return;
    }
    await saveAndAttachAnnotated(win, pngBase64, width, height, false);
  },
  onClose: () => {
    modalOpen = false;
  },
});

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getSelectedWindow(): WinItem | undefined {
  if (selectedHwnd !== null) {
    const found = windows.find((w) => w.hwnd === selectedHwnd);
    if (found) return found;
  }
  if (previousHwnd !== null) {
    const prev = windows.find((w) => w.hwnd === previousHwnd);
    if (prev) return prev;
  }
  return windows.find((w) => !w.isSelf && !w.isMinimized) ?? windows.find((w) => !w.isSelf) ?? windows[0];
}

function getHeroImageSrc(win: WinItem): string {
  const ann = annotatedPreviewCache.get(win.hwnd);
  if (ann) return `data:image/png;base64,${ann}`;
  const crisp = crispPreviewCache.get(win.hwnd);
  if (crisp) return `data:image/png;base64,${crisp.base64}`;
  if (win.thumbBase64) return `data:image/jpeg;base64,${win.thumbBase64}`;
  return "";
}

function render(): void {
  liveDot.className = autoRefresh ? "live-dot" : "live-dot paused";
  btnAuto.textContent = autoRefresh ? "实时刷新: 开" : "实时刷新: 关";

  const caps = app.getHostCapabilities();
  const canUpdateContext = Boolean(caps?.updateModelContext);

  const nonSelf = windows.filter((w) => !w.isSelf);
  const displayList = nonSelf.length > 0 ? nonSelf : windows;
  winCountEl.textContent = `${displayList.length} 个窗口`;

  const selected = getSelectedWindow();
  if (!selected) {
    heroContainer.innerHTML = `<div class="empty">暂未检测到可抓取的桌面应用窗口。<br/>如果刚打开其他软件，请点击右上角“刷新”。</div>`;
    listContainer.innerHTML = "";
    return;
  }

  const isPrev = selected.hwnd === previousHwnd;
  const isAttached = attachedInfo?.hwnd === selected.hwnd;
  const hasAnnotated = annotatedPreviewCache.has(selected.hwnd);
  const crispInfo = crispPreviewCache.get(selected.hwnd);
  const previewSrc = getHeroImageSrc(selected);
  const resText = hasAnnotated
    ? `${selected.width}×${selected.height} · 已标注 PNG`
    : crispInfo
      ? `${crispInfo.width}×${crispInfo.height} · 无损 PNG`
      : `${selected.width}×${selected.height} · 加载原图中…`;

  const thumbHtml = previewSrc
    ? `<img id="hero-thumb-img" class="thumb" src="${previewSrc}" alt="window preview" />`
    : `<div style="color:#888;font-size:12px;">${selected.isMinimized ? "窗口已最小化，请先还原窗口" : "暂无预览"}</div>`;
  const iconHtml = selected.iconBase64
    ? `<div class="app-icon-badge"><img src="data:image/png;base64,${selected.iconBase64}" alt="" /></div>`
    : "";

  heroContainer.innerHTML = `
    <div class="hero-card">
      <div class="hero-label">
        <span>${isPrev ? "上一页应用（自动追踪）" : "已选桌面应用"}</span>
        <span id="hero-res-label">${resText}</span>
      </div>
      <div class="preview-wrap">
        <div id="hero-preview-box" class="preview-box" title="双击放大预览并使用 Excalidraw 画笔标注">
          ${thumbHtml}
          ${hasAnnotated ? `<span class="preview-annotated-tag">已标注 ✓</span>` : ""}
          ${previewSrc ? `<span class="preview-zoom-hint">双击放大 / 画笔标注</span>` : ""}
          <div class="preview-fade"></div>
        </div>
        ${iconHtml}
      </div>
      <div class="hero-name" title="${escHtml(selected.processName)}">附加 ${escHtml(selected.processName)}</div>
      <div class="hero-sub" title="${escHtml(selected.title)}">${escHtml(selected.title)}</div>
      <div class="hero-actions">
        <button id="btn-attach" class="${isAttached ? "attached" : "primary"}" type="button" ${selected.isMinimized || !canUpdateContext ? "disabled" : ""}>
          ${isAttached ? "已附加到任务栏 ✓" : "附加到任务栏"}
        </button>
        <button id="btn-copy" type="button" ${selected.isMinimized ? "disabled" : ""} title="复制 2K 原图/标注图到剪贴板，点进任意侧边聊天按 Ctrl+V 即可粘贴">
          复制图片 (贴到侧边栏)
        </button>
      </div>
      <div id="status-banner" class="status-banner ${statusMessage || isAttached || hasAnnotated ? "visible" : ""}">
        <span>${escHtml(statusMessage || (isAttached ? `已附加：${attachedInfo!.processName}（已挂载到任务栏）` : hasAnnotated ? "已保留你的画笔标注" : ""))}</span>
        <div style="display:flex;gap:4px;">
          ${hasAnnotated ? `<button id="btn-reset-ann" type="button" style="padding:3px 8px;font-size:11px;">恢复实时画面</button>` : ""}
          ${isAttached ? `<button id="btn-clear-ctx" type="button" style="padding:3px 8px;font-size:11px;">取消附加</button>` : ""}
        </div>
      </div>
    </div>
  `;

  document.getElementById("hero-preview-box")?.addEventListener("dblclick", () => {
    void openAnnotatorFor(selected);
  });
  document.getElementById("btn-attach")?.addEventListener("click", () => void handleAttach(selected, false));
  document.getElementById("btn-copy")?.addEventListener("click", () => void handleCopyToClipboard(selected));
  document.getElementById("btn-clear-ctx")?.addEventListener("click", () => void handleClearAttachment());
  document.getElementById("btn-reset-ann")?.addEventListener("click", () => {
    annotatedPreviewCache.delete(selected.hwnd);
    statusMessage = "";
    render();
    void fetchCrispPreview(selected.hwnd);
  });

  listContainer.innerHTML = displayList
    .map((w) => {
      const active = w.hwnd === selected.hwnd ? "active" : "";
      const prevBadge = w.hwnd === previousHwnd ? `<span class="badge">上一页</span>` : "";
      const minBadge = w.isMinimized ? `<span class="badge min">最小化</span>` : "";
      const thumb = w.thumbBase64
        ? `<img class="window-thumb-mini" src="data:image/jpeg;base64,${w.thumbBase64}" alt="" />`
        : `<div class="window-thumb-mini"></div>`;
      const icon = w.iconBase64
        ? `<img class="window-icon-mini" src="data:image/png;base64,${w.iconBase64}" alt="" />`
        : "";
      return `
        <button class="window-item ${active}" data-hwnd="${w.hwnd}" type="button">
          ${thumb}
          ${icon}
          <div class="window-meta">
            <div class="window-proc">${escHtml(w.processName)} ${prevBadge} ${minBadge}</div>
            <div class="window-title">${escHtml(w.title)}</div>
          </div>
        </button>
      `;
    })
    .join("");

  listContainer.querySelectorAll<HTMLButtonElement>(".window-item").forEach((el) => {
    el.addEventListener("click", () => {
      const hwnd = Number(el.dataset.hwnd);
      if (!Number.isNaN(hwnd)) {
        selectedHwnd = hwnd;
        statusMessage = "";
        render();
        void fetchCrispPreview(hwnd);
      }
    });
  });
}

async function openAnnotatorFor(win: WinItem): Promise<void> {
  if (win.isMinimized) return;
  modalOpen = true;
  let src = getHeroImageSrc(win);
  if (!annotatedPreviewCache.has(win.hwnd)) {
    try {
      const res = await app.callServerTool({
        name: "app_preview_window",
        arguments: { hwnd: win.hwnd },
      });
      const prev = res.structuredContent as PreviewResult | undefined;
      if (prev?.ok && prev.imageBase64) {
        const w = prev.width ?? win.width;
        const h = prev.height ?? win.height;
        crispPreviewCache.set(win.hwnd, { base64: prev.imageBase64, width: w, height: h });
        src = `data:image/png;base64,${prev.imageBase64}`;
      }
    } catch {}
  }
  if (!src) {
    modalOpen = false;
    return;
  }
  annotator.open(src);
}

async function saveAndAttachAnnotated(
  win: WinItem,
  pngBase64: string,
  width: number,
  height: number,
  sendImmediately: boolean
): Promise<void> {
  statusMessage = `正在保存标注截图...`;
  annotatedPreviewCache.set(win.hwnd, pngBase64);
  render();

  const res = await app.callServerTool({
    name: "app_save_annotated",
    arguments: {
      imageBase64: pngBase64,
      hwnd: win.hwnd,
      processName: win.processName,
      title: win.title,
      width,
      height,
    },
  });
  const saved = res.structuredContent as PrepareResult | undefined;
  if (!saved?.ok || !saved.resourceUri || !saved.captureId) {
    statusMessage = saved?.error ?? "保存标注图失败";
    render();
    return;
  }

  const caps = app.getHostCapabilities();
  if (caps?.updateModelContext) {
    await app.updateModelContext({
      content: [
        {
          type: "text",
          text: `用户附加了已标注修改的桌面应用截图：\n- 应用：${win.processName}\n- 窗口标题：${win.title}\n- captureId：${saved.captureId}\n- 尺寸：${width}x${height}\n请优先调用 capture_app_window(captureId="${saved.captureId}") 或读取资源 ${saved.resourceUri} 查看用户用画笔标注后的画面。`,
        },
        {
          type: "resource_link",
          uri: saved.resourceUri,
          name: `${win.processName} 已标注截图`,
          mimeType: "image/png",
        },
      ],
    });
  }

  attachedInfo = {
    hwnd: win.hwnd,
    title: win.title,
    processName: win.processName,
    resourceUri: saved.resourceUri,
    captureId: saved.captureId,
  };

  if (sendImmediately && caps?.message) {
    statusMessage = `已发送标注后的 ${win.processName} 截图给模型`;
    render();
    await app.sendMessage({
      role: "user",
      content: [
        {
          type: "text",
          text: `请调用 capture_app_window(captureId="${saved.captureId}") 查看我刚刚用画笔标注过的「${win.processName} - ${win.title}」截图，并重点看我标注的区域。`,
        },
      ],
    });
  } else {
    statusMessage = `已保存并附加标注图到任务栏`;
    render();
  }
}

async function fetchCrispPreview(hwnd: number): Promise<void> {
  if (annotatedPreviewCache.has(hwnd)) return;
  const seq = ++previewReqSeq;
  try {
    const res = await app.callServerTool({
      name: "app_preview_window",
      arguments: { hwnd },
    });
    const prev = res.structuredContent as PreviewResult | undefined;
    if (prev?.ok && prev.imageBase64) {
      const w = prev.width ?? 0;
      const h = prev.height ?? 0;
      crispPreviewCache.set(hwnd, { base64: prev.imageBase64, width: w, height: h });
      if (seq === previewReqSeq && !annotatedPreviewCache.has(hwnd)) {
        const current = getSelectedWindow();
        if (current?.hwnd === hwnd) {
          const img = document.getElementById("hero-thumb-img") as HTMLImageElement | null;
          const resEl = document.getElementById("hero-res-label");
          if (img) {
            img.src = `data:image/png;base64,${prev.imageBase64}`;
            if (resEl && w && h) resEl.textContent = `${w}×${h} · 无损 PNG`;
          } else {
            render();
          }
        }
      }
    } else if (prev?.error) {
      statusMessage = `高清预览失败: ${prev.error}`;
      render();
    }
  } catch (err) {
    statusMessage = `高清预览失败: ${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

async function fetchWindows(): Promise<void> {
  if (loading || modalOpen) return;
  loading = true;
  btnRefresh.disabled = true;
  try {
    const res = await app.callServerTool({
      name: "app_list_windows",
      arguments: {},
    });
    const data = res.structuredContent as ListResult | undefined;
    if (data && Array.isArray(data.windows)) {
      windows = data.windows;
      previousHwnd = data.previousHwnd;
      if (selectedHwnd !== null && !windows.some((w) => w.hwnd === selectedHwnd)) {
        selectedHwnd = null;
      }
    }
  } catch (err) {
    statusMessage = `获取窗口失败: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    loading = false;
    btnRefresh.disabled = false;
    render();
    const sel = getSelectedWindow();
    if (sel && !sel.isMinimized && !annotatedPreviewCache.has(sel.hwnd)) {
      void fetchCrispPreview(sel.hwnd);
    }
  }
}

async function handleAttach(win: WinItem, sendImmediately: boolean): Promise<void> {
  const annPng = annotatedPreviewCache.get(win.hwnd);
  if (annPng) {
    await saveAndAttachAnnotated(win, annPng, win.width, win.height, sendImmediately);
    return;
  }

  statusMessage = `正在实时截取 ${win.processName}...`;
  render();
  try {
    const res = await app.callServerTool({
      name: "app_prepare_attachment",
      arguments: { hwnd: win.hwnd },
    });
    const prep = res.structuredContent as PrepareResult | undefined;
    if (!prep?.ok || !prep.resourceUri || !prep.captureId) {
      statusMessage = prep?.error ?? "截图失败";
      render();
      return;
    }

    const caps = app.getHostCapabilities();
    if (caps?.updateModelContext) {
      await app.updateModelContext({
        content: [
          {
            type: "text",
            text: `用户附加了桌面应用实时窗口截图：\n- 应用：${prep.processName}\n- 窗口标题：${prep.title}\n- HWND：${prep.hwnd}\n- captureId：${prep.captureId}\n- 尺寸：${prep.width}x${prep.height}\n- 截图时间：${prep.capturedAt}\n请读取资源 ${prep.resourceUri} 或调用 capture_app_window(captureId="${prep.captureId}") 查看实时画面。`,
          },
          {
            type: "resource_link",
            uri: prep.resourceUri,
            name: `${prep.processName} 实时截图`,
            mimeType: "image/png",
          },
        ],
      });
    }

    attachedInfo = {
      hwnd: win.hwnd,
      title: prep.title || win.title,
      processName: prep.processName || win.processName,
      resourceUri: prep.resourceUri,
      captureId: prep.captureId,
    };

    if (sendImmediately && caps?.message) {
      statusMessage = `已发送 ${win.processName} 实时画面给模型`;
      render();
      await app.sendMessage({
        role: "user",
        content: [
          {
            type: "text",
            text: `请调用 capture_app_window(captureId="${prep.captureId}") 查看我刚刚附加的「${win.processName} - ${win.title}」最新页面截图，并说明画面内容或等待我接下来的指示。`,
          },
        ],
      });
    } else {
      statusMessage = `已附加「${win.processName}」实时画面到任务栏`;
      render();
    }
  } catch (err) {
    statusMessage = `附加失败: ${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

async function handleCopyToClipboard(win: WinItem): Promise<void> {
  statusMessage = `正在复制 ${win.processName} 到剪贴板...`;
  render();
  try {
    const annPng = annotatedPreviewCache.get(win.hwnd);
    const res = await app.callServerTool({
      name: "app_copy_image_to_clipboard",
      arguments: annPng
        ? { imageBase64: annPng, processName: win.processName, title: win.title }
        : { hwnd: win.hwnd, processName: win.processName, title: win.title },
    });
    const out = res.structuredContent as { ok?: boolean; error?: string; width?: number; height?: number } | undefined;
    if (!out?.ok) {
      statusMessage = out?.error ?? "复制失败";
      render();
      return;
    }
    statusMessage = `已复制「${win.processName}」(${out.width}×${out.height}) ✓ 点进侧边栏输入框按 Ctrl+V 粘贴`;
    render();
  } catch (err) {
    statusMessage = `复制失败: ${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

async function handleClearAttachment(): Promise<void> {
  try {
    if (app.getHostCapabilities()?.updateModelContext) {
      await app.updateModelContext({ content: [] });
    }
    attachedInfo = null;
    statusMessage = "已取消附加";
  } catch (err) {
    statusMessage = `取消失败: ${err instanceof Error ? err.message : String(err)}`;
  }
  render();
}

function restartTimer(): void {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (autoRefresh) {
    refreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !modalOpen) {
        void fetchWindows();
      }
    }, 2500);
  }
}

btnRefresh.addEventListener("click", () => void fetchWindows());
btnAuto.addEventListener("click", () => {
  autoRefresh = !autoRefresh;
  restartTimer();
  render();
});

// Register handlers before connect().
app.ontoolinput = () => {};
app.ontoolresult = () => {
  void fetchWindows();
};
app.ontoolcancelled = () => {
  statusMessage = "操作已取消";
  render();
};
app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init(): Promise<void> {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  await fetchWindows();
  restartTimer();
}

void init();
