export type ToolType =
  | "hand"
  | "pen"
  | "highlighter"
  | "arrow"
  | "rect"
  | "ellipse"
  | "text"
  | "eraser";

export interface Point {
  x: number;
  y: number;
}

export interface DrawElement {
  id: string;
  type: Exclude<ToolType, "hand" | "eraser">;
  color: string;
  strokeWidth: number;
  rough: boolean;
  points?: Point[];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
  fontSize?: number;
}

export interface AnnotatorCallbacks {
  onAttachAnnotated: (pngBase64: string, width: number, height: number, copyToClipboard: boolean) => Promise<void>;
  onClose: () => void;
}

const PALETTE = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ffffff",
  "#111827",
];

const WIDTHS = [2, 4, 8, 14];

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawRoughLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  rough: boolean
): void {
  if (!rough) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }
  const rng = makeRng(seed);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const jitter = Math.min(3.2, Math.max(0.8, len * 0.012));
  for (let pass = 0; pass < 2; pass++) {
    const mx = (x1 + x2) / 2 + (rng() - 0.5) * jitter * 2;
    const my = (y1 + y2) / 2 + (rng() - 0.5) * jitter * 2;
    ctx.beginPath();
    ctx.moveTo(x1 + (rng() - 0.5) * jitter, y1 + (rng() - 0.5) * jitter);
    ctx.quadraticCurveTo(mx, my, x2 + (rng() - 0.5) * jitter, y2 + (rng() - 0.5) * jitter);
    ctx.stroke();
  }
}

function renderElement(ctx: CanvasRenderingContext2D, el: DrawElement): void {
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const seed = hashSeed(el.id);

  if (el.type === "pen" || el.type === "highlighter") {
    const pts = el.points || [];
    if (pts.length === 0) {
      ctx.restore();
      return;
    }
    if (el.type === "highlighter") {
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = Math.max(14, el.strokeWidth * 3.4);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  const x1 = el.x1 ?? 0;
  const y1 = el.y1 ?? 0;
  const x2 = el.x2 ?? 0;
  const y2 = el.y2 ?? 0;

  if (el.type === "rect") {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const right = Math.max(x1, x2);
    const bottom = Math.max(y1, y2);
    if (!el.rough) {
      ctx.strokeRect(left, top, right - left, bottom - top);
    } else {
      drawRoughLine(ctx, left, top, right, top, seed + 1, true);
      drawRoughLine(ctx, right, top, right, bottom, seed + 2, true);
      drawRoughLine(ctx, right, bottom, left, bottom, seed + 3, true);
      drawRoughLine(ctx, left, bottom, left, top, seed + 4, true);
    }
  } else if (el.type === "ellipse") {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    if (rx > 0.5 && ry > 0.5) {
      const passes = el.rough ? 2 : 1;
      const rng = makeRng(seed);
      for (let p = 0; p < passes; p++) {
        ctx.beginPath();
        const jx = el.rough ? (rng() - 0.5) * 2.5 : 0;
        const jy = el.rough ? (rng() - 0.5) * 2.5 : 0;
        ctx.ellipse(cx + jx, cy + jy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (el.type === "arrow") {
    drawRoughLine(ctx, x1, y1, x2, y2, seed + 10, el.rough);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, el.strokeWidth * 3.8);
    const spread = Math.PI / 6.5;
    const ax1 = x2 - headLen * Math.cos(angle - spread);
    const ay1 = y2 - headLen * Math.sin(angle - spread);
    const ax2 = x2 - headLen * Math.cos(angle + spread);
    const ay2 = y2 - headLen * Math.sin(angle + spread);
    drawRoughLine(ctx, x2, y2, ax1, ay1, seed + 11, el.rough);
    drawRoughLine(ctx, x2, y2, ax2, ay2, seed + 12, el.rough);
  } else if (el.type === "text" && el.text) {
    const fontSize = el.fontSize ?? Math.max(20, el.strokeWidth * 4 + 12);
    ctx.font = `600 ${fontSize}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textBaseline = "top";
    const lines = el.text.split("\n");
    const lineHeight = fontSize * 1.25;
    for (let i = 0; i < lines.length; i++) {
      const ly = y1 + i * lineHeight;
      ctx.lineWidth = Math.max(3, fontSize * 0.16);
      ctx.strokeStyle = el.color === "#111827" ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.78)";
      ctx.strokeText(lines[i], x1, ly);
      ctx.fillStyle = el.color;
      ctx.fillText(lines[i], x1, ly);
    }
  }

  ctx.restore();
}

function distancePointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function hitTestElement(el: DrawElement, pt: Point, threshold: number): boolean {
  const pad = Math.max(threshold, el.strokeWidth / 2 + 6);
  if (el.type === "pen" || el.type === "highlighter") {
    const pts = el.points || [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[Math.min(i + 1, pts.length - 1)];
      if (distancePointToSegment(pt, a, b) <= pad * (el.type === "highlighter" ? 1.8 : 1)) {
        return true;
      }
    }
    return false;
  }
  const x1 = el.x1 ?? 0;
  const y1 = el.y1 ?? 0;
  const x2 = el.x2 ?? 0;
  const y2 = el.y2 ?? 0;
  if (el.type === "arrow") {
    return distancePointToSegment(pt, { x: x1, y: y1 }, { x: x2, y: y2 }) <= pad;
  }
  if (el.type === "rect") {
    const l = Math.min(x1, x2);
    const r = Math.max(x1, x2);
    const t = Math.min(y1, y2);
    const b = Math.max(y1, y2);
    return (
      distancePointToSegment(pt, { x: l, y: t }, { x: r, y: t }) <= pad ||
      distancePointToSegment(pt, { x: r, y: t }, { x: r, y: b }) <= pad ||
      distancePointToSegment(pt, { x: r, y: b }, { x: l, y: b }) <= pad ||
      distancePointToSegment(pt, { x: l, y: b }, { x: l, y: t }) <= pad
    );
  }
  if (el.type === "ellipse") {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(1, Math.abs(x2 - x1) / 2);
    const ry = Math.max(1, Math.abs(y2 - y1) / 2);
    const norm = Math.hypot((pt.x - cx) / rx, (pt.y - cy) / ry);
    return Math.abs(norm - 1) * Math.min(rx, ry) <= pad + 4;
  }
  if (el.type === "text") {
    const fs = el.fontSize ?? 24;
    const lines = (el.text || "").split("\n");
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    const w = maxLen * fs * 0.65;
    const h = lines.length * fs * 1.25;
    return pt.x >= x1 - pad && pt.x <= x1 + w + pad && pt.y >= y1 - pad && pt.y <= y1 + h + pad;
  }
  return false;
}

export class AnnotatorModal {
  private root: HTMLElement;
  private stage: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private zoomLabel: HTMLElement;
  private textInputOverlay: HTMLTextAreaElement;

  private bgImage: HTMLImageElement | null = null;
  private imgWidth = 1;
  private imgHeight = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  private tool: ToolType = "pen";
  private color = PALETTE[0];
  private strokeWidth = 4;
  private rough = true;

  private elements: DrawElement[] = [];
  private undoStack: DrawElement[][] = [];
  private redoStack: DrawElement[][] = [];
  private activeElement: DrawElement | null = null;

  private isPanning = false;
  private spacePressed = false;
  private panStartX = 0;
  private panStartY = 0;
  private panOrigOffsetX = 0;
  private panOrigOffsetY = 0;

  private pendingTextPos: Point | null = null;
  private isOpen = false;
  private busy = false;
  private callbacks: AnnotatorCallbacks;

  constructor(callbacks: AnnotatorCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "annotator-modal";
    this.root.innerHTML = `
      <div class="ann-top-bar">
        <div class="ann-tools" role="toolbar" aria-label="标注工具">
          <button type="button" data-tool="hand" title="抓手移动 (H / 空格)">✋<span>H</span></button>
          <button type="button" data-tool="pen" class="active" title="画笔 (1)">✏️<span>1</span></button>
          <button type="button" data-tool="highlighter" title="荧光笔 (2)">🖍️<span>2</span></button>
          <button type="button" data-tool="arrow" title="箭头 (3)">↗️<span>3</span></button>
          <button type="button" data-tool="rect" title="矩形 (4)">⬜<span>4</span></button>
          <button type="button" data-tool="ellipse" title="椭圆 (5)">⭕<span>5</span></button>
          <button type="button" data-tool="text" title="文字 (6)">T<span>6</span></button>
          <button type="button" data-tool="eraser" title="橡皮擦 (7)">🧹<span>7</span></button>
        </div>
        <div class="ann-actions-right">
          <button type="button" id="ann-undo" title="撤销 (Ctrl+Z)">↶</button>
          <button type="button" id="ann-redo" title="重做 (Ctrl+Y)">↷</button>
          <button type="button" id="ann-clear" title="清空标注">清空</button>
          <button type="button" id="ann-close" title="关闭 (Esc)">✕</button>
        </div>
      </div>

      <div class="ann-style-bar">
        <div class="ann-colors">
          ${PALETTE.map(
            (c, i) =>
              `<button type="button" class="ann-swatch ${i === 0 ? "active" : ""}" data-color="${c}" style="background:${c};" title="${c}"></button>`
          ).join("")}
        </div>
        <div class="ann-divider"></div>
        <div class="ann-widths">
          ${WIDTHS.map(
            (w) =>
              `<button type="button" class="ann-width-btn ${w === 4 ? "active" : ""}" data-width="${w}" title="粗细 ${w}px"><span style="height:${Math.min(10, Math.max(2, w))}px;"></span></button>`
          ).join("")}
        </div>
        <div class="ann-divider"></div>
        <button type="button" id="ann-rough" class="ann-toggle active" title="Excalidraw 手绘质感">手绘风</button>
      </div>

      <div class="ann-stage" id="ann-stage">
        <canvas id="ann-canvas"></canvas>
        <textarea id="ann-text-input" class="ann-text-input" rows="1" placeholder="输入标注文字，Ctrl+Enter 确认"></textarea>
        <div class="ann-zoom-bar">
          <button type="button" id="ann-zoom-out" title="缩小">−</button>
          <button type="button" id="ann-zoom-fit" title="适应窗口"><span id="ann-zoom-label">100%</span></button>
          <button type="button" id="ann-zoom-in" title="放大">+</button>
          <button type="button" id="ann-zoom-100" title="1:1 原图尺寸">1:1</button>
        </div>
      </div>

      <div class="ann-bottom-bar">
        <span class="ann-hint">滚轮缩放 · 空格拖拽平移 · 双击或按 1-7 切换工具</span>
        <div class="ann-bottom-btns">
          <button type="button" id="ann-save-attach" class="primary">保存标注并附加到任务栏</button>
          <button type="button" id="ann-save-copy">复制标注图 (贴到侧边栏)</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.stage = this.root.querySelector("#ann-stage")!;
    this.canvas = this.root.querySelector("#ann-canvas")!;
    this.ctx = this.canvas.getContext("2d")!;
    this.zoomLabel = this.root.querySelector("#ann-zoom-label")!;
    this.textInputOverlay = this.root.querySelector("#ann-text-input")!;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.setTool(btn.dataset.tool as ToolType);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>(".ann-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.color = btn.dataset.color || "#ef4444";
        this.root.querySelectorAll(".ann-swatch").forEach((s) => s.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>(".ann-width-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.strokeWidth = Number(btn.dataset.width || 4);
        this.root.querySelectorAll(".ann-width-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    const roughBtn = this.root.querySelector("#ann-rough")!;
    roughBtn.addEventListener("click", () => {
      this.rough = !this.rough;
      roughBtn.classList.toggle("active", this.rough);
    });

    this.root.querySelector("#ann-undo")!.addEventListener("click", () => this.undo());
    this.root.querySelector("#ann-redo")!.addEventListener("click", () => this.redo());
    this.root.querySelector("#ann-clear")!.addEventListener("click", () => this.clearAll());
    this.root.querySelector("#ann-close")!.addEventListener("click", () => this.close());

    this.root.querySelector("#ann-zoom-in")!.addEventListener("click", () => this.zoomBy(1.25));
    this.root.querySelector("#ann-zoom-out")!.addEventListener("click", () => this.zoomBy(0.8));
    this.root.querySelector("#ann-zoom-fit")!.addEventListener("click", () => this.fitToStage());
    this.root.querySelector("#ann-zoom-100")!.addEventListener("click", () => this.zoomToOne());

    this.root.querySelector("#ann-save-attach")!.addEventListener("click", () => void this.exportAndFinish(false));
    this.root.querySelector("#ann-save-copy")!.addEventListener("click", () => void this.exportAndFinish(true));

    this.canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    this.canvas.addEventListener("pointermove", (e) => this.onPointerMove(e));
    window.addEventListener("pointerup", (e) => this.onPointerUp(e));

    this.stage.addEventListener(
      "wheel",
      (e) => {
        if (!this.isOpen) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const rect = this.canvas.getBoundingClientRect();
        this.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );

    this.textInputOverlay.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        this.commitTextInput();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.cancelTextInput();
      }
    });

    this.textInputOverlay.addEventListener("blur", () => {
      if (this.pendingTextPos) {
        this.commitTextInput();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (!this.isOpen) return;
      if (document.activeElement === this.textInputOverlay) return;

      if (e.code === "Space") {
        this.spacePressed = true;
        this.updateCursor();
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        this.close();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        this.redo();
        return;
      }

      const keyMap: Record<string, ToolType> = {
        h: "hand",
        "1": "pen",
        "2": "highlighter",
        "3": "arrow",
        "4": "rect",
        "5": "ellipse",
        "6": "text",
        "7": "eraser",
      };
      const mapped = keyMap[e.key.toLowerCase()];
      if (mapped) this.setTool(mapped);
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        this.spacePressed = false;
        this.updateCursor();
      }
    });

    const ro = new ResizeObserver(() => {
      if (this.isOpen) {
        this.resizeCanvas();
        this.redraw();
      }
    });
    ro.observe(this.stage);
  }

  public open(imageSrc: string): void {
    const img = new Image();
    img.onload = () => {
      this.bgImage = img;
      this.imgWidth = img.naturalWidth || img.width || 1280;
      this.imgHeight = img.naturalHeight || img.height || 720;
      this.elements = [];
      this.undoStack = [];
      this.redoStack = [];
      this.isOpen = true;
      this.root.classList.add("open");
      this.resizeCanvas();
      this.fitToStage();
      this.updateCursor();
    };
    img.src = imageSrc;
  }

  public close(): void {
    this.cancelTextInput();
    this.isOpen = false;
    this.root.classList.remove("open");
    this.callbacks.onClose();
  }

  private setTool(tool: ToolType): void {
    if (this.pendingTextPos && tool !== "text") {
      this.commitTextInput();
    }
    this.tool = tool;
    this.root.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.classList.toggle("active", (btn as HTMLElement).dataset.tool === tool);
    });
    this.updateCursor();
  }

  private updateCursor(): void {
    if (this.isPanning || this.spacePressed || this.tool === "hand") {
      this.canvas.style.cursor = this.isPanning ? "grabbing" : "grab";
    } else if (this.tool === "text") {
      this.canvas.style.cursor = "text";
    } else if (this.tool === "eraser") {
      this.canvas.style.cursor = "cell";
    } else {
      this.canvas.style.cursor = "crosshair";
    }
  }

  private resizeCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.stage.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  private fitToStage(): void {
    const rect = this.stage.getBoundingClientRect();
    const pad = 24;
    const availW = Math.max(80, rect.width - pad * 2);
    const availH = Math.max(80, rect.height - pad * 2);
    this.scale = Math.min(availW / this.imgWidth, availH / this.imgHeight, 2);
    this.offsetX = (rect.width - this.imgWidth * this.scale) / 2;
    this.offsetY = (rect.height - this.imgHeight * this.scale) / 2;
    this.updateZoomLabel();
    this.redraw();
  }

  private zoomToOne(): void {
    const rect = this.stage.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const imgX = (cx - this.offsetX) / this.scale;
    const imgY = (cy - this.offsetY) / this.scale;
    this.scale = 1;
    this.offsetX = cx - imgX * this.scale;
    this.offsetY = cy - imgY * this.scale;
    this.updateZoomLabel();
    this.redraw();
  }

  private zoomBy(factor: number): void {
    const rect = this.stage.getBoundingClientRect();
    this.zoomAt(factor, rect.width / 2, rect.height / 2);
  }

  private zoomAt(factor: number, viewX: number, viewY: number): void {
    const next = Math.min(6, Math.max(0.15, this.scale * factor));
    const imgX = (viewX - this.offsetX) / this.scale;
    const imgY = (viewY - this.offsetY) / this.scale;
    this.scale = next;
    this.offsetX = viewX - imgX * this.scale;
    this.offsetY = viewY - imgY * this.scale;
    this.updateZoomLabel();
    this.redraw();
  }

  private updateZoomLabel(): void {
    this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
  }

  private toImageCoords(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.offsetX) / this.scale,
      y: (clientY - rect.top - this.offsetY) / this.scale,
    };
  }

  private pushUndo(): void {
    this.undoStack.push(JSON.parse(JSON.stringify(this.elements)) as DrawElement[]);
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack = [];
  }

  private undo(): void {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(JSON.parse(JSON.stringify(this.elements)) as DrawElement[]);
    this.elements = this.undoStack.pop()!;
    this.redraw();
  }

  private redo(): void {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(JSON.parse(JSON.stringify(this.elements)) as DrawElement[]);
    this.elements = this.redoStack.pop()!;
    this.redraw();
  }

  private clearAll(): void {
    if (this.elements.length === 0) return;
    this.pushUndo();
    this.elements = [];
    this.redraw();
  }

  private onPointerDown(e: PointerEvent): void {
    if (!this.isOpen) return;
    if (e.button === 1 || this.spacePressed || this.tool === "hand") {
      this.isPanning = true;
      this.panStartX = e.clientX;
      this.panStartY = e.clientY;
      this.panOrigOffsetX = this.offsetX;
      this.panOrigOffsetY = this.offsetY;
      this.canvas.setPointerCapture(e.pointerId);
      this.updateCursor();
      return;
    }

    if (e.button !== 0) return;
    const pt = this.toImageCoords(e.clientX, e.clientY);

    if (this.tool === "text") {
      if (this.pendingTextPos) {
        this.commitTextInput();
      }
      this.openTextInput(pt, e.clientX, e.clientY);
      return;
    }

    if (this.tool === "eraser") {
      this.canvas.setPointerCapture(e.pointerId);
      this.eraseAt(pt);
      return;
    }

    this.pushUndo();
    this.canvas.setPointerCapture(e.pointerId);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const scaledStroke = Math.max(2, Math.round(this.strokeWidth / Math.min(1, this.scale)));

    if (this.tool === "pen" || this.tool === "highlighter") {
      this.activeElement = {
        id,
        type: this.tool,
        color: this.color,
        strokeWidth: scaledStroke,
        rough: false,
        points: [pt],
      };
    } else {
      this.activeElement = {
        id,
        type: this.tool,
        color: this.color,
        strokeWidth: scaledStroke,
        rough: this.rough,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      };
    }
    this.elements.push(this.activeElement);
    this.redraw();
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.isOpen) return;
    if (this.isPanning) {
      this.offsetX = this.panOrigOffsetX + (e.clientX - this.panStartX);
      this.offsetY = this.panOrigOffsetY + (e.clientY - this.panStartY);
      this.redraw();
      return;
    }

    const pt = this.toImageCoords(e.clientX, e.clientY);

    if (this.tool === "eraser" && e.buttons === 1) {
      this.eraseAt(pt);
      return;
    }

    if (!this.activeElement) return;
    if (this.activeElement.type === "pen" || this.activeElement.type === "highlighter") {
      const pts = this.activeElement.points!;
      const prev = pts[pts.length - 1];
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5 / this.scale) {
        pts.push(pt);
        this.redraw();
      }
    } else {
      this.activeElement.x2 = pt.x;
      this.activeElement.y2 = pt.y;
      this.redraw();
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursor();
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {}
      return;
    }
    if (this.activeElement) {
      this.activeElement = null;
      this.redraw();
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {}
    }
  }

  private eraseAt(pt: Point): void {
    const threshold = 10 / this.scale;
    for (let i = this.elements.length - 1; i >= 0; i--) {
      if (hitTestElement(this.elements[i], pt, threshold)) {
        this.pushUndo();
        this.elements.splice(i, 1);
        this.redraw();
        break;
      }
    }
  }

  private openTextInput(imgPt: Point, clientX: number, clientY: number): void {
    this.pendingTextPos = imgPt;
    const stageRect = this.stage.getBoundingClientRect();
    const left = Math.max(8, Math.min(stageRect.width - 190, clientX - stageRect.left));
    const top = Math.max(8, Math.min(stageRect.height - 60, clientY - stageRect.top));
    this.textInputOverlay.style.left = `${left}px`;
    this.textInputOverlay.style.top = `${top}px`;
    this.textInputOverlay.style.color = this.color;
    this.textInputOverlay.value = "";
    this.textInputOverlay.classList.add("visible");
    window.setTimeout(() => this.textInputOverlay.focus(), 10);
  }

  private commitTextInput(): void {
    const pos = this.pendingTextPos;
    const text = this.textInputOverlay.value.trim();
    this.pendingTextPos = null;
    this.textInputOverlay.classList.remove("visible");
    if (!pos || !text) return;

    this.pushUndo();
    const fontSize = Math.max(22, Math.round((this.strokeWidth * 4 + 14) / Math.min(1, this.scale)));
    this.elements.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: "text",
      color: this.color,
      strokeWidth: this.strokeWidth,
      rough: false,
      x1: pos.x,
      y1: pos.y,
      text,
      fontSize,
    });
    this.redraw();
  }

  private cancelTextInput(): void {
    this.pendingTextPos = null;
    this.textInputOverlay.value = "";
    this.textInputOverlay.classList.remove("visible");
  }

  private redraw(): void {
    const dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const ctx = this.ctx;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    ctx.setTransform(this.scale * dpr, 0, 0, this.scale * dpr, this.offsetX * dpr, this.offsetY * dpr);

    if (this.bgImage) {
      ctx.save();
      ctx.imageSmoothingEnabled = this.scale < 1.5;
      ctx.imageSmoothingQuality = "high";
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = 24 / this.scale;
      ctx.drawImage(this.bgImage, 0, 0, this.imgWidth, this.imgHeight);
      ctx.restore();
    }

    for (const el of this.elements) {
      renderElement(ctx, el);
    }
  }

  private async exportAndFinish(copyToClipboard: boolean): Promise<void> {
    if (!this.bgImage || this.busy) return;
    this.busy = true;
    const btnAttach = this.root.querySelector("#ann-save-attach") as HTMLButtonElement;
    const btnCopy = this.root.querySelector("#ann-save-copy") as HTMLButtonElement;
    btnAttach.disabled = true;
    btnCopy.disabled = true;
    try {
      const offscreen = document.createElement("canvas");
      offscreen.width = this.imgWidth;
      offscreen.height = this.imgHeight;
      const octx = offscreen.getContext("2d")!;
      octx.drawImage(this.bgImage, 0, 0, this.imgWidth, this.imgHeight);
      for (const el of this.elements) {
        renderElement(octx, el);
      }
      const dataUrl = offscreen.toDataURL("image/png");
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
      await this.callbacks.onAttachAnnotated(base64, this.imgWidth, this.imgHeight, copyToClipboard);
      this.close();
    } finally {
      this.busy = false;
      btnAttach.disabled = false;
      btnCopy.disabled = false;
    }
  }
}
