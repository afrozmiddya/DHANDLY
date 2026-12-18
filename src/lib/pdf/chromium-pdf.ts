import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { DhandlyError } from "@/lib/db/repository";

const execFileAsync = promisify(execFile);

let cachedFontCss: string | null = null;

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
      const dirs = fs
        .readdirSync(pwDir)
        .filter((d) => d.startsWith("chromium-") || d.startsWith("chromium_headless_shell-"));
      for (const dir of dirs) {
        const winExe = path.join(pwDir, dir, "chrome-win64", "chrome.exe");
        if (fs.existsSync(winExe)) return winExe;
        const headlessExe = path.join(
          pwDir,
          dir,
          "chrome-headless-shell-win64",
          "chrome-headless-shell.exe"
        );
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
  if (cachedFontCss !== null) return cachedFontCss;

  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const specs: Array<{ family: string; file: string }> = [
    { family: "Noto Sans", file: "NotoSans-Regular.ttf" },
    { family: "Noto Sans Bengali", file: "NotoSansBengali-Regular.ttf" },
    { family: "Noto Sans Devanagari", file: "NotoSansDevanagari-Regular.ttf" },
  ];

  const rules: string[] = [];
  for (const spec of specs) {
    const fullPath = path.join(fontsDir, spec.file);
    if (!fs.existsSync(fullPath)) continue;
    const b64 = fs.readFileSync(fullPath).toString("base64");
    rules.push(
      `@font-face { font-family: '${spec.family}'; src: url('data:font/ttf;base64,${b64}') format('truetype'); font-weight: 400; font-style: normal; }`
    );
  }
  cachedFontCss = rules.join("\n");
  return cachedFontCss;
}

async function resolveLaunchOptions(
  executableFinder: () => string | null = findChromiumExecutable,
  sparticuzFinder: () => Promise<string | null> = async () =>
    process.platform === "linux" || process.env.VERCEL === "1"
      ? (await chromium.executablePath()) || null
      : null
): Promise<{
  executablePath: string;
  args: string[];
}> {
  const localExe = executableFinder();
  if (localExe) {
    return {
      executablePath: localExe,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu"],
    };
  }

  const sparticuzExe = await sparticuzFinder();
  if (sparticuzExe) {
    return {
      executablePath: sparticuzExe,
      args: [...chromium.args, "--no-sandbox", "--disable-setuid-sandbox"],
    };
  }

  throw new DhandlyError(
    "Unicode PDF rendering is unavailable because no Chromium executable was found.",
    "SERVICE_UNAVAILABLE"
  );
}

export async function renderHtmlToPdfBytes(
  html: string,
  opts?: {
    executableFinder?: () => string | null;
    sparticuzFinder?: () => Promise<string | null>;
  }
): Promise<Uint8Array> {
  const { executablePath, args } = await resolveLaunchOptions(
    opts?.executableFinder,
    opts?.sparticuzFinder
  );

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    browser = await puppeteer.launch({
      executablePath,
      args,
      headless: true,
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "12mm", right: "12mm", bottom: "12mm", left: "12mm" },
    });
    return new Uint8Array(pdfBuffer);
  } catch (puppeteerErr) {
    // Fallback to direct headless CLI only if local Chrome/Edge rejected puppeteer pipe
    const localExe = findChromiumExecutable();
    if (localExe) {
      const id = randomUUID();
      const tmpDir = os.tmpdir();
      const htmlPath = path.join(tmpDir, `dhandly-pdf-${id}.html`);
      const pdfPath = path.join(tmpDir, `dhandly-pdf-${id}.pdf`);
      try {
        fs.writeFileSync(htmlPath, html, "utf8");
        await execFileAsync(
          localExe,
          [
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            `--print-to-pdf=${pdfPath}`,
            toFileUrl(htmlPath),
          ],
          { timeout: 25000 }
        );
        if (fs.existsSync(pdfPath)) {
          return new Uint8Array(fs.readFileSync(pdfPath));
        }
      } catch {
        // Fall through to structured operational error below
      } finally {
        try {
          if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
        } catch {}
        try {
          if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
        } catch {}
      }
    }

    const msg = puppeteerErr instanceof Error ? puppeteerErr.message : String(puppeteerErr);
    console.error(
      `[UnicodePDF] Failed to render PDF (platform=${process.platform}, vercel=${Boolean(process.env.VERCEL)}): ${msg}`
    );
    throw new DhandlyError(
      "Unicode PDF generation failed because the headless Chromium engine could not render this document.",
      "SERVICE_UNAVAILABLE"
    );
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
