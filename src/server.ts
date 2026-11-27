import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const WIN_SNAP_EXE = path.join(PLUGIN_ROOT, "bin", "win-snap.exe");
const PANEL_HTML_PATH = path.join(__dirname, "panel.html");
const PANEL_URI = "ui://app-snap/panel.html";

function parseDataDir(): string {
  const arg = process.argv.find((a) => a.startsWith("--data-dir="));
  if (arg) {
    return arg.slice("--data-dir=".length);
  }
  return path.join(PLUGIN_ROOT, ".data");
}

const DATA_DIR = parseDataDir();
const CAPTURES_DIR = path.join(DATA_DIR, "captures");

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

interface ListOutput {
  previousHwnd: number | null;
  windows: WinItem[];
}

interface CaptureOutput {
  ok: boolean;
  error?: string;
  hwnd?: number;
  pid?: number;
  processName?: string;
  title?: string;
  width?: number;
  height?: number;
  path?: string;
  iconBase64?: string;
}

interface PreviewOutput {
  ok: boolean;
  error?: string;
  hwnd?: number;
  processName?: string;
  title?: string;
  width?: number;
  height?: number;
  origWidth?: number;
  origHeight?: number;
  imageBase64?: string;
}

interface StoredCapture {
  id: string;
  filePath: string;
  hwnd: number;
  processName: string;
  title: string;
  capturedAt: string;
}

const captureRegistry = new Map<string, StoredCapture>();

async function runWinSnap<T>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync(WIN_SNAP_EXE, args, {
    encoding: "utf8",
    maxBuffer: 40 * 1024 * 1024,
    windowsHide: true,
  });
  const clean = stdout.replace(/^\uFEFF/, "").trim();
  return JSON.parse(clean) as T;
}

async function listWindows(withThumbs: boolean): Promise<ListOutput> {
  const args = withThumbs
    ? ["list", "--thumb-width", "720", "--max-thumbs", "8"]
    : ["list", "--thumb-width", "0", "--max-thumbs", "0"];
  return runWinSnap<ListOutput>(args);
}

async function captureWindow(target: string | number): Promise<{
  cap: CaptureOutput;
  base64: string;
  captureId: string;
  resourceUri: string;
  capturedAt: string;
}> {
  await fs.mkdir(CAPTURES_DIR, { recursive: true });
  const captureId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const outPath = path.join(CAPTURES_DIR, `${captureId}.png`);
  const cap = await runWinSnap<CaptureOutput>([
    "capture",
    String(target),
    outPath,
    "--max-width",
    "2560",
  ]);
  if (!cap.ok || !cap.path) {
    throw new Error(cap.error || "Capture failed");
  }
  const buf = await fs.readFile(cap.path);
  const base64 = buf.toString("base64");
  const capturedAt = new Date().toISOString();
  const resourceUri = `snap://capture/${captureId}.png`;
  captureRegistry.set(captureId, {
    id: captureId,
    filePath: cap.path,
    hwnd: cap.hwnd ?? 0,
    processName: cap.processName ?? "unknown",
    title: cap.title ?? "",
    capturedAt,
  });
  // Keep registry bounded to latest 30 captures.
  if (captureRegistry.size > 30) {
    const oldest = captureRegistry.keys().next().value;
    if (oldest) captureRegistry.delete(oldest);
  }
  return { cap, base64, captureId, resourceUri, capturedAt };
}

async function saveAnnotatedCapture(params: {
  imageBase64: string;
  hwnd: number;
  processName: string;
  title: string;
}): Promise<{
  captureId: string;
  resourceUri: string;
  filePath: string;
  capturedAt: string;
}> {
  await fs.mkdir(CAPTURES_DIR, { recursive: true });
  const captureId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const filePath = path.join(CAPTURES_DIR, `${captureId}.png`);
  const cleanB64 = params.imageBase64.replace(/^data:image\/png;base64,/, "");
  await fs.writeFile(filePath, Buffer.from(cleanB64, "base64"));
  const capturedAt = new Date().toISOString();
  const resourceUri = `snap://capture/${captureId}.png`;
  captureRegistry.set(captureId, {
    id: captureId,
    filePath,
    hwnd: params.hwnd,
    processName: params.processName,
    title: params.title,
    capturedAt,
  });
  if (captureRegistry.size > 30) {
    const oldest = captureRegistry.keys().next().value;
    if (oldest) captureRegistry.delete(oldest);
  }
  return { captureId, resourceUri, filePath, capturedAt };
}

const server = new McpServer(
  { name: "app-snap", version: "1.0.0" },
  { capabilities: { tools: {}, resources: {} } }
);

registerAppResource(
  server,
  "附加桌面应用面板",
  PANEL_URI,
  { description: "Codex-style live desktop window picker and preview" },
  async () => ({
    contents: [
      {
        uri: PANEL_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: await fs.readFile(PANEL_HTML_PATH, "utf8"),
        _meta: { ui: { prefersBorder: false } },
      },
    ],
  })
);

server.registerResource(
  "captured-window-image",
  new ResourceTemplate("snap://capture/{id}.png", { list: undefined }),
  {
    title: "Captured Desktop Window Screenshot",
    description: "Live PNG screenshot captured from a desktop application window",
    mimeType: "image/png",
  },
  async (uri, variables) => {
    const id = String(variables.id || "");
    const entry = captureRegistry.get(id);
    const targetPath = entry?.filePath ?? path.join(CAPTURES_DIR, `${id}.png`);
    const buf = await fs.readFile(targetPath);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "image/png",
          blob: buf.toString("base64"),
        },
      ],
    };
  }
);

registerAppTool(
  server,
  "open_app_picker",
  {
    title: "附加应用",
    description: "打开附加桌面应用实时预览面板，选择上一页或任意打开的 Windows 应用窗口并抓图附加到对话。",
    inputSchema: z.object({
      filter: z.string().optional().describe("可选的应用名称过滤词"),
    }),
    _meta: {
      ui: { resourceUri: PANEL_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "附加应用" },
          { type: "global", title: "附加应用" },
        ],
      },
    },
  },
  async () => ({
    content: [{ type: "text", text: "已打开「附加应用」实时窗口面板，请在面板中选择要附加的应用窗口。" }],
    structuredContent: { ok: true },
  })
);

registerAppTool(
  server,
  "app_list_windows",
  {
    title: "List Desktop Windows (UI)",
    description: "Internal UI tool to list open desktop windows with live thumbnails.",
    inputSchema: z.object({}),
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        visibility: ["app"],
      },
    },
  },
  async () => {
    const data = await listWindows(true);
    return {
      content: [{ type: "text", text: `Found ${data.windows.length} windows.` }],
      structuredContent: data as unknown as Record<string, unknown>,
    };
  }
);

registerAppTool(
  server,
  "app_preview_window",
  {
    title: "Preview Desktop Window (UI)",
    description: "Internal UI tool to fetch a crisp lossless PNG preview for the selected window.",
    inputSchema: z.object({
      hwnd: z.number().describe("Target HWND"),
    }),
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        visibility: ["app"],
      },
    },
  },
  async ({ hwnd }) => {
    try {
      const prev = await runWinSnap<PreviewOutput>([
        "preview",
        String(hwnd),
        "--max-width",
        "2560",
      ]);
      return {
        content: [{ type: "text", text: prev.ok ? "OK" : prev.error || "Preview failed" }],
        structuredContent: prev as unknown as Record<string, unknown>,
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        structuredContent: {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }
);

registerAppTool(
  server,
  "app_save_annotated",
  {
    title: "Save Annotated Screenshot (UI)",
    description: "Internal UI tool to save an annotated PNG screenshot and register it as a resource.",
    inputSchema: z.object({
      imageBase64: z.string().describe("PNG base64 of the annotated screenshot"),
      hwnd: z.number(),
      processName: z.string(),
      title: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        visibility: ["app"],
      },
    },
  },
  async ({ imageBase64, hwnd, processName, title, width, height }) => {
    try {
      const saved = await saveAnnotatedCapture({ imageBase64, hwnd, processName, title });
      return {
        content: [{ type: "text", text: `Saved annotated capture ${saved.captureId}` }],
        structuredContent: {
          ok: true,
          captureId: saved.captureId,
          resourceUri: saved.resourceUri,
          filePath: saved.filePath,
          hwnd,
          processName,
          title,
          width: width ?? 0,
          height: height ?? 0,
          capturedAt: saved.capturedAt,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        structuredContent: {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }
);

registerAppTool(
  server,
  "app_copy_image_to_clipboard",
  {
    title: "Copy Screenshot to Clipboard (UI)",
    description: "Internal UI tool to copy a crisp 2K or annotated PNG screenshot to the Windows clipboard for pasting into any side chat.",
    inputSchema: z.object({
      hwnd: z.number().optional().describe("Target HWND; defaults to previous window"),
      imageBase64: z.string().optional().describe("Optional annotated PNG base64 to copy instead of capturing fresh"),
      processName: z.string().optional(),
      title: z.string().optional(),
    }),
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        visibility: ["app"],
      },
    },
  },
  async ({ hwnd, imageBase64, processName, title }) => {
    try {
      let targetPath = "";
      let proc = processName ?? "DesktopApp";
      let winTitle = title ?? "";
      let width = 0;
      let height = 0;

      if (imageBase64) {
        await fs.mkdir(CAPTURES_DIR, { recursive: true });
        targetPath = path.join(CAPTURES_DIR, `clipboard-${Date.now()}.png`);
        const cleanB64 = imageBase64.replace(/^data:image\/png;base64,/, "");
        await fs.writeFile(targetPath, Buffer.from(cleanB64, "base64"));
      } else {
        const target = hwnd !== undefined ? hwnd : "previous";
        const { cap } = await captureWindow(target);
        targetPath = cap.path!;
        proc = cap.processName ?? proc;
        winTitle = cap.title ?? winTitle;
        width = cap.width ?? 0;
        height = cap.height ?? 0;
      }

      const clip = await runWinSnap<{ ok: boolean; width?: number; height?: number; error?: string }>([
        "clipboard-file",
        targetPath,
      ]);
      if (!clip.ok) {
        throw new Error(clip.error || "Clipboard copy failed");
      }

      return {
        content: [{ type: "text", text: `Copied ${proc} screenshot to clipboard` }],
        structuredContent: {
          ok: true,
          processName: proc,
          title: winTitle,
          width: width || clip.width || 0,
          height: height || clip.height || 0,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        structuredContent: {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }
);

registerAppTool(
  server,
  "app_prepare_attachment",
  {
    title: "Prepare Window Attachment (UI)",
    description: "Internal UI tool to capture a window and register an attachment resource.",
    inputSchema: z.object({
      hwnd: z.number().optional().describe("Target HWND; defaults to previous window"),
    }),
    _meta: {
      ui: {
        resourceUri: PANEL_URI,
        visibility: ["app"],
      },
    },
  },
  async ({ hwnd }) => {
    try {
      const target = hwnd !== undefined ? hwnd : "previous";
      const { cap, captureId, resourceUri, capturedAt } = await captureWindow(target);
      return {
        content: [{ type: "text", text: `Captured ${cap.processName} (${cap.title})` }],
        structuredContent: {
          ok: true,
          captureId,
          resourceUri,
          filePath: cap.path,
          hwnd: cap.hwnd,
          processName: cap.processName,
          title: cap.title,
          width: cap.width,
          height: cap.height,
          capturedAt,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        structuredContent: {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }
);

server.registerTool(
  "list_app_windows",
  {
    title: "列出当前打开的桌面应用窗口",
    description: "列出当前 Windows 桌面上打开的可见应用窗口，并标出切回 Antigravity 前的上一页应用。",
    inputSchema: z.object({}),
  },
  async () => {
    const data = await listWindows(false);
    const summary = data.windows
      .filter((w) => !w.isSelf)
      .map((w) => ({
        hwnd: w.hwnd,
        processName: w.processName,
        title: w.title,
        size: `${w.width}x${w.height}`,
        isMinimized: w.isMinimized,
        isPreviousApp: w.hwnd === data.previousHwnd,
      }));
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ previousHwnd: data.previousHwnd, windows: summary }, null, 2),
        },
      ],
    };
  }
);

server.registerTool(
  "capture_app_window",
  {
    title: "实时抓取桌面应用窗口截图",
    description:
      "对指定的 Windows 桌面应用窗口进行实时截图并返回图像。如果不传参数，默认抓取用户切回 Antigravity 前的上一页应用窗口；若传入 captureId，则直接返回对应的已保存/已标注截图。",
    inputSchema: z.object({
      hwnd: z.number().optional().describe("目标窗口句柄 HWND（从 list_app_windows 获取）"),
      appName: z.string().optional().describe("可选：按进程名或窗口标题关键词匹配，例如 Chrome、Figma、微信"),
      captureId: z.string().optional().describe("可选：读取已保存或已标注的截图 ID"),
    }),
  },
  async ({ hwnd, appName, captureId }) => {
    try {
      if (captureId) {
        const entry = captureRegistry.get(captureId);
        const targetPath = entry?.filePath ?? path.join(CAPTURES_DIR, `${captureId}.png`);
        const buf = await fs.readFile(targetPath);
        const base64 = buf.toString("base64");
        return {
          content: [
            {
              type: "image",
              data: base64,
              mimeType: "image/png",
            },
            {
              type: "text",
              text: `已读取截图（${captureId}）：\n- 应用：${entry?.processName ?? "unknown"}\n- 标题：${entry?.title ?? ""}\n- 句柄 HWND：${entry?.hwnd ?? 0}\n- 时间：${entry?.capturedAt ?? ""}\n- 资源 URI：snap://capture/${captureId}.png`,
            },
          ],
        };
      }

      let target: string | number = hwnd !== undefined ? hwnd : "previous";
      if (hwnd === undefined && appName) {
        const list = await listWindows(false);
        const q = appName.toLowerCase();
        const match =
          list.windows.find(
            (w) =>
              !w.isSelf &&
              !w.isMinimized &&
              (w.processName.toLowerCase().includes(q) || w.title.toLowerCase().includes(q))
          ) ??
          list.windows.find(
            (w) =>
              !w.isSelf &&
              (w.processName.toLowerCase().includes(q) || w.title.toLowerCase().includes(q))
          );
        if (!match) {
          return {
            isError: true,
            content: [{ type: "text", text: `未找到匹配 "${appName}" 的桌面应用窗口。` }],
          };
        }
        target = match.hwnd;
      }

      const { cap, base64, resourceUri, capturedAt } = await captureWindow(target);
      return {
        content: [
          {
            type: "image",
            data: base64,
            mimeType: "image/png",
          },
          {
            type: "text",
            text: `已实时截取窗口：\n- 应用：${cap.processName}\n- 标题：${cap.title}\n- 句柄 HWND：${cap.hwnd}\n- 分辨率：${cap.width}x${cap.height}\n- 时间：${capturedAt}\n- 文件路径：${cap.path}\n- 资源 URI：${resourceUri}`,
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `抓图失败：${err instanceof Error ? err.message : String(err)}` }],
      };
    }
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("app-snap MCP server error:", err);
  process.exit(1);
});
