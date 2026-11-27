using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace WinSnap
{
    internal static class Program
    {
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOPMOST = 0x00000008;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_APPWINDOW = 0x00040000;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        private const int DWMWA_CLOAKED = 14;
        private const uint PW_RENDERFULLCONTENT = 0x00000002;
        private const int WM_GETICON = 0x007F;
        private const int ICON_SMALL = 0;
        private const int ICON_BIG = 1;
        private const int ICON_SMALL2 = 2;
        private const int GCLP_HICON = -14;
        private const int GCLP_HICONSM = -34;
        private const uint SMTO_ABORTIFHUNG = 0x0002;

        private static readonly HashSet<string> IgnoredProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "TextInputHost",
            "SearchHost",
            "SearchApp",
            "ShellExperienceHost",
            "StartMenuExperienceHost",
            "LockApp",
            "ScreenClippingHost",
            "SnippingTool"
        };

        private static readonly HashSet<string> IgnoredClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Progman",
            "WorkerW",
            "Shell_TrayWnd",
            "Shell_SecondaryTrayWnd",
            "Windows.UI.Core.CoreWindow",
            "NotifyIconOverflowWindow"
        };

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern IntPtr GetShellWindow();

        [DllImport("user32.dll")]
        private static extern IntPtr GetDesktopWindow();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("shcore.dll")]
        private static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessageTimeout(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        [DllImport("user32.dll", EntryPoint = "GetClassLongPtr")]
        private static extern IntPtr GetClassLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetClassLong")]
        private static extern uint GetClassLong32(IntPtr hWnd, int nIndex);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        private sealed class WindowItem
        {
            public long Hwnd;
            public int Pid;
            public string ProcessName;
            public string ExePath;
            public string Title;
            public string ClassName;
            public int Width;
            public int Height;
            public bool IsMinimized;
            public bool IsTopMost;
            public bool IsForeground;
            public bool IsSelf;
            public int ZOrder;
            public string IconBase64;
            public string ThumbBase64;
        }

        private static long GetExStyle(IntPtr hwnd)
        {
            if (IntPtr.Size == 8) return GetWindowLongPtr64(hwnd, GWL_EXSTYLE).ToInt64();
            return GetWindowLong32(hwnd, GWL_EXSTYLE);
        }

        private static IntPtr GetClassIconPtr(IntPtr hwnd, int index)
        {
            if (IntPtr.Size == 8) return GetClassLongPtr64(hwnd, index);
            return new IntPtr(unchecked((int)GetClassLong32(hwnd, index)));
        }

        private static void InitDpi()
        {
            try
            {
                if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return;
            }
            catch { }
            try
            {
                if (SetProcessDpiAwareness(2) == 0) return;
            }
            catch { }
            try { SetProcessDPIAware(); } catch { }
        }

        private static string GetTitle(IntPtr hwnd)
        {
            int len = GetWindowTextLength(hwnd);
            if (len <= 0) return string.Empty;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hwnd, sb, sb.Capacity);
            return sb.ToString().Trim();
        }

        private static string GetWinClass(IntPtr hwnd)
        {
            var sb = new StringBuilder(256);
            GetClassName(hwnd, sb, sb.Capacity);
            return sb.ToString();
        }

        private static bool IsCloaked(IntPtr hwnd)
        {
            int cloaked = 0;
            int hr = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int)));
            return hr == 0 && cloaked != 0;
        }

        private static RECT GetBounds(IntPtr hwnd)
        {
            RECT rect;
            int hr = DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(RECT)));
            if (hr != 0)
            {
                GetWindowRect(hwnd, out rect);
            }
            return rect;
        }

        private static List<WindowItem> EnumerateAppWindows(int thumbWidth, int maxThumbs)
        {
            IntPtr shell = GetShellWindow();
            IntPtr desktop = GetDesktopWindow();
            IntPtr fg = GetForegroundWindow();
            var items = new List<WindowItem>();
            var procCache = new Dictionary<int, Tuple<string, string>>();
            int zOrder = 0;
            int thumbCount = 0;

            EnumWindows((hwnd, lParam) =>
            {
                if (hwnd == shell || hwnd == desktop) return true;
                if (!IsWindowVisible(hwnd)) return true;
                if (IsCloaked(hwnd)) return true;

                long exStyle = GetExStyle(hwnd);
                bool isTool = (exStyle & WS_EX_TOOLWINDOW) != 0;
                bool isApp = (exStyle & WS_EX_APPWINDOW) != 0;
                bool noActivate = (exStyle & WS_EX_NOACTIVATE) != 0;
                if (isTool && !isApp) return true;
                if (noActivate && !isApp) return true;

                string title = GetTitle(hwnd);
                if (string.IsNullOrEmpty(title)) return true;

                string cls = GetWinClass(hwnd);
                if (IgnoredClasses.Contains(cls)) return true;

                bool minimized = IsIconic(hwnd);
                RECT rect = GetBounds(hwnd);
                int w = rect.Right - rect.Left;
                int h = rect.Bottom - rect.Top;
                if (!minimized && (w < 140 || h < 90)) return true;

                uint pidU;
                GetWindowThreadProcessId(hwnd, out pidU);
                int pid = unchecked((int)pidU);

                Tuple<string, string> procInfo;
                if (!procCache.TryGetValue(pid, out procInfo))
                {
                    string pname = "unknown";
                    string exePath = string.Empty;
                    try
                    {
                        using (var p = Process.GetProcessById(pid))
                        {
                            pname = p.ProcessName;
                            try { exePath = p.MainModule != null ? p.MainModule.FileName : string.Empty; } catch { }
                        }
                    }
                    catch { }
                    procInfo = Tuple.Create(pname, exePath);
                    procCache[pid] = procInfo;
                }

                if (IgnoredProcesses.Contains(procInfo.Item1)) return true;

                bool isSelf = string.Equals(procInfo.Item1, "Antigravity", StringComparison.OrdinalIgnoreCase);
                bool isTopMost = (exStyle & WS_EX_TOPMOST) != 0;

                string iconB64 = ExtractIconBase64(hwnd, procInfo.Item2);
                string thumbB64 = string.Empty;
                if (thumbWidth > 0 && !minimized && !isSelf && thumbCount < maxThumbs)
                {
                    thumbB64 = CaptureThumbnailBase64(hwnd, w, h, thumbWidth);
                    if (!string.IsNullOrEmpty(thumbB64)) thumbCount++;
                }

                items.Add(new WindowItem
                {
                    Hwnd = hwnd.ToInt64(),
                    Pid = pid,
                    ProcessName = procInfo.Item1,
                    ExePath = procInfo.Item2,
                    Title = title,
                    ClassName = cls,
                    Width = w,
                    Height = h,
                    IsMinimized = minimized,
                    IsTopMost = isTopMost,
                    IsForeground = hwnd == fg,
                    IsSelf = isSelf,
                    ZOrder = zOrder++,
                    IconBase64 = iconB64,
                    ThumbBase64 = thumbB64
                });

                return true;
            }, IntPtr.Zero);

            return items;
        }

        private static string ExtractIconBase64(IntPtr hwnd, string exePath)
        {
            try
            {
                IntPtr hIcon = IntPtr.Zero;
                IntPtr res;
                SendMessageTimeout(hwnd, WM_GETICON, new IntPtr(ICON_BIG), IntPtr.Zero, SMTO_ABORTIFHUNG, 60, out res);
                hIcon = res;
                if (hIcon == IntPtr.Zero)
                {
                    SendMessageTimeout(hwnd, WM_GETICON, new IntPtr(ICON_SMALL2), IntPtr.Zero, SMTO_ABORTIFHUNG, 60, out res);
                    hIcon = res;
                }
                if (hIcon == IntPtr.Zero)
                {
                    SendMessageTimeout(hwnd, WM_GETICON, new IntPtr(ICON_SMALL), IntPtr.Zero, SMTO_ABORTIFHUNG, 60, out res);
                    hIcon = res;
                }
                if (hIcon == IntPtr.Zero) hIcon = GetClassIconPtr(hwnd, GCLP_HICON);
                if (hIcon == IntPtr.Zero) hIcon = GetClassIconPtr(hwnd, GCLP_HICONSM);

                if (hIcon != IntPtr.Zero)
                {
                    using (Icon ico = Icon.FromHandle(hIcon))
                    using (Bitmap bmp = new Bitmap(ico.ToBitmap(), new Size(32, 32)))
                    using (MemoryStream ms = new MemoryStream())
                    {
                        bmp.Save(ms, ImageFormat.Png);
                        return Convert.ToBase64String(ms.ToArray());
                    }
                }

                if (!string.IsNullOrEmpty(exePath) && File.Exists(exePath))
                {
                    using (Icon ico = Icon.ExtractAssociatedIcon(exePath))
                    {
                        if (ico != null)
                        {
                            using (Bitmap bmp = new Bitmap(ico.ToBitmap(), new Size(32, 32)))
                            using (MemoryStream ms = new MemoryStream())
                            {
                                bmp.Save(ms, ImageFormat.Png);
                                return Convert.ToBase64String(ms.ToArray());
                            }
                        }
                    }
                }
            }
            catch { }
            return string.Empty;
        }

        private static Bitmap CaptureWindowBitmap(IntPtr hwnd, out int origW, out int origH)
        {
            RECT fullRect;
            GetWindowRect(hwnd, out fullRect);
            RECT extRect = GetBounds(hwnd);

            int fw = Math.Max(1, fullRect.Right - fullRect.Left);
            int fh = Math.Max(1, fullRect.Bottom - fullRect.Top);
            origW = Math.Max(1, extRect.Right - extRect.Left);
            origH = Math.Max(1, extRect.Bottom - extRect.Top);

            using (var rawBmp = new Bitmap(fw, fh, PixelFormat.Format32bppArgb))
            {
                bool ok = false;
                using (var g = Graphics.FromImage(rawBmp))
                {
                    IntPtr hdc = g.GetHdc();
                    try
                    {
                        ok = PrintWindow(hwnd, hdc, PW_RENDERFULLCONTENT);
                        if (!ok)
                        {
                            ok = PrintWindow(hwnd, hdc, 0);
                        }
                    }
                    finally
                    {
                        g.ReleaseHdc(hdc);
                    }
                }

                if (!ok) return null;

                int cropX = Math.Max(0, extRect.Left - fullRect.Left);
                int cropY = Math.Max(0, extRect.Top - fullRect.Top);
                int cropW = Math.Min(origW, fw - cropX);
                int cropH = Math.Min(origH, fh - cropY);
                if (cropW <= 0 || cropH <= 0)
                {
                    cropX = 0; cropY = 0; cropW = fw; cropH = fh;
                }

                origW = cropW;
                origH = cropH;
                var cropped = new Bitmap(cropW, cropH, PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(cropped))
                {
                    g.DrawImage(rawBmp, new Rectangle(0, 0, cropW, cropH), new Rectangle(cropX, cropY, cropW, cropH), GraphicsUnit.Pixel);
                }
                return cropped;
            }
        }

        private static Bitmap ResizeBitmap(Bitmap src, int maxWidth)
        {
            if (maxWidth <= 0 || src.Width <= maxWidth) return (Bitmap)src.Clone();
            int newW = maxWidth;
            int newH = Math.Max(1, (int)Math.Round(src.Height * ((double)maxWidth / src.Width)));
            var dst = new Bitmap(newW, newH, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(dst))
            {
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(src, 0, 0, newW, newH);
            }
            return dst;
        }

        private static ImageCodecInfo GetJpegCodec()
        {
            foreach (var c in ImageCodecInfo.GetImageEncoders())
            {
                if (c.FormatID == ImageFormat.Jpeg.Guid) return c;
            }
            return null;
        }

        private static string CaptureThumbnailBase64(IntPtr hwnd, int w, int h, int thumbWidth)
        {
            try
            {
                int ow, oh;
                using (var bmp = CaptureWindowBitmap(hwnd, out ow, out oh))
                {
                    if (bmp == null) return string.Empty;
                    using (var thumb = ResizeBitmap(bmp, thumbWidth))
                    using (var ms = new MemoryStream())
                    {
                        var codec = GetJpegCodec();
                        if (codec != null)
                        {
                            var ep = new EncoderParameters(1);
                            ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 92L);
                            thumb.Save(ms, codec, ep);
                        }
                        else
                        {
                            thumb.Save(ms, ImageFormat.Jpeg);
                        }
                        return Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
            catch
            {
                return string.Empty;
            }
        }

        private static WindowItem FindPreviousWindow(List<WindowItem> list)
        {
            foreach (var w in list)
            {
                if (!w.IsSelf && !w.IsMinimized && !w.IsTopMost) return w;
            }
            foreach (var w in list)
            {
                if (!w.IsSelf && !w.IsMinimized) return w;
            }
            foreach (var w in list)
            {
                if (!w.IsSelf) return w;
            }
            return null;
        }

        private static string Esc(string s)
        {
            if (s == null) return "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (char c in s)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 32) sb.AppendFormat("\\u{0:x4}", (int)c);
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        private static void WriteWindowJson(StringBuilder sb, WindowItem w)
        {
            sb.Append('{');
            sb.AppendFormat("\"hwnd\":{0},", w.Hwnd);
            sb.AppendFormat("\"pid\":{0},", w.Pid);
            sb.AppendFormat("\"processName\":\"{0}\",", Esc(w.ProcessName));
            sb.AppendFormat("\"title\":\"{0}\",", Esc(w.Title));
            sb.AppendFormat("\"width\":{0},", w.Width);
            sb.AppendFormat("\"height\":{0},", w.Height);
            sb.AppendFormat("\"isMinimized\":{0},", w.IsMinimized ? "true" : "false");
            sb.AppendFormat("\"isTopMost\":{0},", w.IsTopMost ? "true" : "false");
            sb.AppendFormat("\"isForeground\":{0},", w.IsForeground ? "true" : "false");
            sb.AppendFormat("\"isSelf\":{0},", w.IsSelf ? "true" : "false");
            sb.AppendFormat("\"zOrder\":{0},", w.ZOrder);
            sb.AppendFormat("\"iconBase64\":\"{0}\",", Esc(w.IconBase64));
            sb.AppendFormat("\"thumbBase64\":\"{0}\"", Esc(w.ThumbBase64));
            sb.Append('}');
        }

        private static int CmdList(string[] args)
        {
            int thumbWidth = 480;
            int maxThumbs = 8;
            for (int i = 1; i < args.Length; i++)
            {
                if (args[i] == "--thumb-width" && i + 1 < args.Length) int.TryParse(args[++i], out thumbWidth);
                else if (args[i] == "--max-thumbs" && i + 1 < args.Length) int.TryParse(args[++i], out maxThumbs);
            }

            var list = EnumerateAppWindows(thumbWidth, maxThumbs);
            var prev = FindPreviousWindow(list);
            var sb = new StringBuilder();
            sb.Append('{');
            sb.Append("\"previousHwnd\":").Append(prev != null ? prev.Hwnd.ToString() : "null").Append(',');
            sb.Append("\"windows\":[");
            for (int i = 0; i < list.Count; i++)
            {
                if (i > 0) sb.Append(',');
                WriteWindowJson(sb, list[i]);
            }
            sb.Append("]}");
            Console.WriteLine(sb.ToString());
            return 0;
        }

        private static int CmdCapture(string[] args)
        {
            if (args.Length < 3)
            {
                Console.Error.WriteLine("Usage: WinSnap.exe capture <hwnd|previous> <outPath> [--max-width 1600]");
                return 2;
            }
            string target = args[1];
            string outPath = args[2];
            int maxWidth = 2560;
            for (int i = 3; i < args.Length; i++)
            {
                if (args[i] == "--max-width" && i + 1 < args.Length) int.TryParse(args[++i], out maxWidth);
            }

            var list = EnumerateAppWindows(0, 0);
            WindowItem chosen = null;
            if (string.Equals(target, "previous", StringComparison.OrdinalIgnoreCase))
            {
                chosen = FindPreviousWindow(list);
            }
            else
            {
                long hwndVal;
                if (long.TryParse(target, out hwndVal))
                {
                    chosen = list.Find(x => x.Hwnd == hwndVal);
                    if (chosen == null)
                    {
                        IntPtr ptr = new IntPtr(hwndVal);
                        if (IsWindowVisible(ptr))
                        {
                            uint pidU;
                            GetWindowThreadProcessId(ptr, out pidU);
                            string pname = "unknown";
                            try { using (var p = Process.GetProcessById(unchecked((int)pidU))) pname = p.ProcessName; } catch { }
                            chosen = new WindowItem
                            {
                                Hwnd = hwndVal,
                                Pid = unchecked((int)pidU),
                                ProcessName = pname,
                                Title = GetTitle(ptr),
                                IsMinimized = IsIconic(ptr),
                                IconBase64 = ExtractIconBase64(ptr, "")
                            };
                        }
                    }
                }
            }

            if (chosen == null)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"No target window found\"}");
                return 1;
            }

            if (chosen.IsMinimized)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"Target window is minimized; restore it first\",\"title\":\"" + Esc(chosen.Title) + "\",\"processName\":\"" + Esc(chosen.ProcessName) + "\"}");
                return 1;
            }

            IntPtr targetHwnd = new IntPtr(chosen.Hwnd);
            int ow, oh;
            using (var bmp = CaptureWindowBitmap(targetHwnd, out ow, out oh))
            {
                if (bmp == null)
                {
                    Console.WriteLine("{\"ok\":false,\"error\":\"PrintWindow failed\"}");
                    return 1;
                }

                string dir = Path.GetDirectoryName(Path.GetFullPath(outPath));
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);

                using (var finalBmp = ResizeBitmap(bmp, maxWidth))
                {
                    finalBmp.Save(outPath, ImageFormat.Png);
                    var sb = new StringBuilder();
                    sb.Append('{');
                    sb.Append("\"ok\":true,");
                    sb.AppendFormat("\"hwnd\":{0},", chosen.Hwnd);
                    sb.AppendFormat("\"pid\":{0},", chosen.Pid);
                    sb.AppendFormat("\"processName\":\"{0}\",", Esc(chosen.ProcessName));
                    sb.AppendFormat("\"title\":\"{0}\",", Esc(chosen.Title));
                    sb.AppendFormat("\"width\":{0},", finalBmp.Width);
                    sb.AppendFormat("\"height\":{0},", finalBmp.Height);
                    sb.AppendFormat("\"path\":\"{0}\",", Esc(Path.GetFullPath(outPath)));
                    sb.AppendFormat("\"iconBase64\":\"{0}\"", Esc(chosen.IconBase64));
                    sb.Append('}');
                    Console.WriteLine(sb.ToString());
                }
            }
            return 0;
        }

        private static int CmdDebug()
        {
            IntPtr shell = GetShellWindow();
            IntPtr desktop = GetDesktopWindow();
            int total = 0, vis = 0, uncloaked = 0, titled = 0, sized = 0;
            EnumWindows((hwnd, lParam) =>
            {
                total++;
                if (hwnd == shell || hwnd == desktop) return true;
                if (!IsWindowVisible(hwnd)) return true;
                vis++;
                if (IsCloaked(hwnd)) return true;
                uncloaked++;
                string t = GetTitle(hwnd);
                if (string.IsNullOrEmpty(t)) return true;
                titled++;
                RECT r = GetBounds(hwnd);
                long ex = GetExStyle(hwnd);
                Console.Error.WriteLine("WIN hwnd=" + hwnd + " ex=0x" + ex.ToString("x") + " w=" + (r.Right - r.Left) + " h=" + (r.Bottom - r.Top) + " cls=" + GetWinClass(hwnd) + " title=" + t);
                if (r.Right - r.Left >= 140 && r.Bottom - r.Top >= 90) sized++;
                return true;
            }, IntPtr.Zero);
            Console.WriteLine("{\"total\":" + total + ",\"vis\":" + vis + ",\"uncloaked\":" + uncloaked + ",\"titled\":" + titled + ",\"sized\":" + sized + "}");
            return 0;
        }

        private static int CmdPreview(string[] args)
        {
            if (args.Length < 2)
            {
                Console.Error.WriteLine("Usage: WinSnap.exe preview <hwnd|previous> [--max-width 2560]");
                return 2;
            }
            string target = args[1];
            int maxWidth = 2560;
            for (int i = 2; i < args.Length; i++)
            {
                if (args[i] == "--max-width" && i + 1 < args.Length) int.TryParse(args[++i], out maxWidth);
            }

            var list = EnumerateAppWindows(0, 0);
            WindowItem chosen = null;
            if (string.Equals(target, "previous", StringComparison.OrdinalIgnoreCase))
            {
                chosen = FindPreviousWindow(list);
            }
            else
            {
                long hwndVal;
                if (long.TryParse(target, out hwndVal))
                {
                    chosen = list.Find(x => x.Hwnd == hwndVal);
                }
            }

            if (chosen == null)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"No target window found\"}");
                return 1;
            }
            if (chosen.IsMinimized)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"Target window is minimized\"}");
                return 1;
            }

            int ow, oh;
            using (var bmp = CaptureWindowBitmap(new IntPtr(chosen.Hwnd), out ow, out oh))
            {
                if (bmp == null)
                {
                    Console.WriteLine("{\"ok\":false,\"error\":\"PrintWindow failed\"}");
                    return 1;
                }
                using (var finalBmp = ResizeBitmap(bmp, maxWidth))
                using (var ms = new MemoryStream())
                {
                    finalBmp.Save(ms, ImageFormat.Png);
                    string b64 = Convert.ToBase64String(ms.ToArray());
                    var sb = new StringBuilder();
                    sb.Append('{');
                    sb.Append("\"ok\":true,");
                    sb.AppendFormat("\"hwnd\":{0},", chosen.Hwnd);
                    sb.AppendFormat("\"processName\":\"{0}\",", Esc(chosen.ProcessName));
                    sb.AppendFormat("\"title\":\"{0}\",", Esc(chosen.Title));
                    sb.AppendFormat("\"width\":{0},", finalBmp.Width);
                    sb.AppendFormat("\"height\":{0},", finalBmp.Height);
                    sb.AppendFormat("\"origWidth\":{0},", ow);
                    sb.AppendFormat("\"origHeight\":{0},", oh);
                    sb.AppendFormat("\"imageBase64\":\"{0}\"", Esc(b64));
                    sb.Append('}');
                    Console.WriteLine(sb.ToString());
                }
            }
            return 0;
        }

        private static int CmdClipboardFile(string[] args)
        {
            if (args.Length < 2)
            {
                Console.Error.WriteLine("Usage: WinSnap.exe clipboard-file <pngPath>");
                return 2;
            }
            string filePath = args[1];
            if (!File.Exists(filePath))
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"Image file not found\"}");
                return 1;
            }
            try
            {
                using (var raw = Image.FromFile(filePath))
                using (var bmp = new Bitmap(raw))
                {
                    Clipboard.SetDataObject(bmp, true, 10, 50);
                    Console.WriteLine("{\"ok\":true,\"width\":" + bmp.Width + ",\"height\":" + bmp.Height + "}");
                }
                return 0;
            }
            catch (Exception ex)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"" + Esc(ex.Message) + "\"}");
                return 1;
            }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            InitDpi();
            if (args.Length > 0 && args[0] == "debug")
            {
                return CmdDebug();
            }
            if (args.Length > 0 && args[0] == "clipboard-file")
            {
                return CmdClipboardFile(args);
            }
            if (args.Length > 0 && args[0] == "preview")
            {
                return CmdPreview(args);
            }
            if (args.Length == 0 || args[0] == "list")
            {
                return CmdList(args);
            }
            if (args[0] == "capture")
            {
                return CmdCapture(args);
            }
            Console.Error.WriteLine("Unknown command: " + args[0]);
            return 2;
        }
    }
}
