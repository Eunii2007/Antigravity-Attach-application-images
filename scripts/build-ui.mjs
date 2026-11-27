import esbuild from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const result = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/app.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  write: false,
});

const jsCode = result.outputFiles[0].text;
const template = await fs.readFile(path.join(root, "src/ui/template.html"), "utf8");
const finalHtml = template.replace("/*__INLINE_SCRIPT__*/", () => jsCode);

await fs.mkdir(path.join(root, "dist"), { recursive: true });
await fs.writeFile(path.join(root, "dist/panel.html"), finalHtml, "utf8");
console.log(`Built dist/panel.html (${Buffer.byteLength(finalHtml, "utf8")} bytes)`);
