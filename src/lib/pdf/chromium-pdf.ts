import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function toFileUrl(filePath: string): string {
  const resolved = path.resolve(filePath).replace(/\\/g, "/");
  return encodeURI(resolved.startsWith("/") ? `file://${resolved}` : `file:///${resolved}`);
}

export function findChromiumExecutable(): string | null {
  const envPath = process.env.CHROMIUM_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) return envPath;

  const staticCandidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];
  for (const candidate of staticCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  // Check local Playwright cache on Windows/Linux
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const pwDir = path.join(localAppData, "ms-playwright");
    if (fs.existsSync(pwDir)) {
      const dirs = fs.readdirSync(pwDir).filter((d) => d.startsWith("chromium-") || d.startsWith("chromium_headless_shell-"));
      for (const dir of dirs) {
        const winExe = path.join(pwDir, dir, "chrome-win64", "chrome.exe");
        if (fs.existsSync(winExe)) return winExe;
        const headlessExe = path.join(pwDir, dir, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
        if (fs.existsSync(headlessExe)) return headlessExe;
      }
    }
  }

  return null;
}

export function escapeHtml(input: string | number | null | undefined): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildNotoFontFaceCss(): string {
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const latin = path.join(fontsDir, "NotoSans-Regular.ttf");
  const bengali = path.join(fontsDir, "NotoSansBengali-Regular.ttf");
  const devanagari = path.join(fontsDir, "NotoSansDevanagari-Regular.ttf");

  const rules: string[] = [];
  if (fs.existsSync(latin)) {
    rules.push(`@font-face { font-family: 'Noto Sans'; src: url('${toFileUrl(latin)}') format('truetype'); font-weight: 400; font-style: normal; }`);
  }
  if (fs.existsSync(bengali)) {
    rules.push(`@font-face { font-family: 'Noto Sans Bengali'; src: url('${toFileUrl(bengali)}') format('truetype'); font-weight: 400; font-style: normal; }`);
  }
  if (fs.existsSync(devanagari)) {
    rules.push(`@font-face { font-family: 'Noto Sans Devanagari'; src: url('${toFileUrl(devanagari)}') format('truetype'); font-weight: 400; font-style: normal; }`);
  }
  return rules.join("\n");
}

export async function renderHtmlToPdfBytes(html: string): Promise<Uint8Array | null> {
  const exe = findChromiumExecutable();
  if (!exe) return null;

  const id = randomUUID();
  const tmpDir = os.tmpdir();
  const htmlPath = path.join(tmpDir, `dhandly-pdf-${id}.html`);
  const pdfPath = path.join(tmpDir, `dhandly-pdf-${id}.pdf`);

  try {
    fs.writeFileSync(htmlPath, html, "utf8");
    await execFileAsync(
      exe,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--allow-file-access-from-files",
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        toFileUrl(htmlPath),
      ],
      { timeout: 25000 }
    );
    if (!fs.existsSync(pdfPath)) return null;
    return new Uint8Array(fs.readFileSync(pdfPath));
  } finally {
    try {
      if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
    } catch {}
    try {
      if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
    } catch {}
  }
}
