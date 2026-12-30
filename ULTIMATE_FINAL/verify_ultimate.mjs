import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PW_CORE_PATH ||
    path.join(process.env.LOCALAPPDATA, "railguard-tools", "pw-runner", "node_modules", "playwright-core"),
);

const FRONTEND_URL = process.env.FRONTEND_URL || "http://127.0.0.1:5173";
const OUT_DIR = path.resolve(process.env.OUT_DIR || "./ULTIMATE_FINAL");
const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL || "";
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD || "";

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error("Set QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD environment variables before running.");
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const errors = [];
const failedRequests = [];
const overflowIssues = [];
const checks = {
  judgeModeWorks: false,
  modelCardWorks: false,
  twinComparisonReadoutWorks: false,
  exactlySevenAgentsNonSkipped: false,
  mlBatchSwitchClearsStale: false,
  agentsBatchSwitchClearsStale: false,
  guidedDemoAll10Steps: false,
  downloadPdfOk: false,
};

async function checkViewport(page, label) {
  const res = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const parseRgb = (str) => {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
    };
    const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const aside = document.querySelector("aside");
    const asideBg = aside ? getComputedStyle(aside).backgroundColor : null;
    return {
      overflow,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyLum: Number(lum(parseRgb(bodyBg)).toFixed(3)),
      asideLum: asideBg ? Number(lum(parseRgb(asideBg)).toFixed(3)) : null,
    };
  });
  if (res.overflow) overflowIssues.push(`${label}: ${res.scrollWidth} > ${res.innerWidth}`);
  if (res.bodyLum < 0.75) errors.push(`Dark body on ${label}`);
  if (res.asideLum !== null && res.asideLum < 0.75) errors.push(`Dark sidebar on ${label}`);
  return res;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("401")) errors.push(`CONSOLE_ERROR: ${m.text()}`);
  });
  page.on("response", (resp) => {
    if (resp.status() >= 400 && !resp.url().includes("/auth/me") && !resp.url().includes("/auth/refresh")) {
      failedRequests.push(`${resp.status()} ${resp.url()}`);
    }
  });

  await page.goto(FRONTEND_URL, { waitUntil: "networkidle" });
  const navPerf = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    return n
      ? {
          ttfbMs: Math.round(n.responseStart),
          domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
          loadEventMs: Math.round(n.loadEventEnd),
        }
      : {};
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, "01_Landing_Page.png"), fullPage: true });
  await page.getByRole("button", { name: /open workspace login/i }).click();
  await page.getByLabel(/email address/i).fill(ADMIN_EMAIL);
  await page.getByLabel(/^password$/i).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: /sign in securely/i }).click();
  await page.getByText(/Interactive Synthetic Network Topology/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "02_Command_Center.png"), fullPage: true });

  // Judge Presentation Mode
  await page.getByRole("button", { name: /^Judge Mode$/i }).click();
  await page.getByRole("dialog", { name: /judge presentation mode/i }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT_DIR, "03_Judge_Mode.png"), fullPage: false });
  await page.getByRole("button", { name: /^Next →$/i }).click();
  checks.judgeModeWorks = await page.getByText(/2 \/ 10/i).isVisible();
  await page.getByRole("button", { name: /Exit \(Esc\)/i }).click();

  const nav = page.locator('nav[aria-label="Primary navigation"]');

  // ML Predictions + Model Card + stale clearing
  await nav.getByRole("button", { name: /^ml predictions$/i }).click();
  await page.getByText(/5× Asset-Grouped/i).waitFor({ timeout: 15000 });
  const activeModel = ((await page.getByLabel(/select saved model run/i).locator("option:checked").textContent()) || "").split("·")[0].trim();
  await page.getByRole("tab", { name: /Model Card/i }).click();
  await page.getByText(/Out-of-Scope \/ Prohibited Use/i).waitFor({ timeout: 10000 });
  checks.modelCardWorks = true;
  await page.screenshot({ path: path.join(OUT_DIR, "04_ML_Model_Card.png"), fullPage: false });

  const mlSel = page.locator("label", { hasText: /Dataset Batch/i }).locator("select");
  const mlSmall = await mlSel.locator("option", { hasText: /SMALL/i }).first().getAttribute("value");
  if (mlSmall) {
    await mlSel.selectOption(mlSmall);
    await page.waitForTimeout(200);
    checks.mlBatchSwitchClearsStale = !(await page.locator("main").innerText()).includes(activeModel);
    const mlLarge = await mlSel.locator("option", { hasText: /LARGE/i }).first().getAttribute("value");
    if (mlLarge) await mlSel.selectOption(mlLarge);
  }

  // Digital Twin + Side-by-Side Comparison readout
  await nav.getByRole("button", { name: /^digital twin 3d$/i }).click();
  await page.getByText(/Cumulative Change/i).waitFor({ timeout: 15000 });
  checks.twinComparisonReadoutWorks = true;
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT_DIR, "05_Digital_Twin_Compare.png"), fullPage: false });

  // AI Research Agents (7/7 non-SKIPPED + stale clear)
  await nav.getByRole("button", { name: /^ai research agents$/i }).click();
  await page.getByText(/Interconnected Multi-Agent Orchestration Map/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(300);
  const agText = await page.locator("main").innerText();
  const activeWf = ((await page.getByLabel(/select workflow/i).locator("option:checked").textContent()) || "").split("·")[0].trim();
  checks.exactlySevenAgentsNonSkipped = !/SKIPPED/.test(agText);
  await page.screenshot({ path: path.join(OUT_DIR, "06_AI_Agents.png"), fullPage: true });
  const agSel = page.locator("label", { hasText: /Dataset Batch/i }).locator("select");
  const agSmall = await agSel.locator("option", { hasText: /SMALL/i }).first().getAttribute("value");
  if (agSmall) {
    await agSel.selectOption(agSmall);
    await page.waitForTimeout(200);
    checks.agentsBatchSwitchClearsStale = !(await page.locator("main").innerText()).includes(activeWf);
  }

  // Reports PDF Download
  await nav.getByRole("button", { name: /^reports & reviews$/i }).click();
  await page.waitForTimeout(300);
  const pdfBtn = page.getByRole("button", { name: /pdf/i }).first();
  if ((await pdfBtn.count()) > 0) {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 10000 }), pdfBtn.click()]);
    const p = await dl.path();
    checks.downloadPdfOk = Boolean(p && fs.statSync(p).size > 20000);
  }

  // 10-step Guided Demo
  await nav.getByRole("button", { name: /^help & guided demo$/i }).click();
  await page.getByRole("button", { name: /^Start Guided Demo$/i }).click();
  await page.getByText(/Guided Demo · Step 1 \/ 10/i).waitFor({ timeout: 15000 });
  for (let s = 2; s <= 10; s++) {
    await page.getByRole("button", { name: /Next Step →/i }).click();
    await page.getByText(new RegExp(`Guided Demo · Step ${s} / 10`, "i")).waitFor({ timeout: 15000 });
  }
  checks.guidedDemoAll10Steps = true;
  await page.getByRole("button", { name: /Finish Tour/i }).click();

  // 5-viewport responsive sweep
  const vps = [];
  for (const vp of [{ w: 1920, h: 1080, l: "1920" }, { w: 1440, h: 900, l: "1440" }, { w: 1366, h: 768, l: "1366" }, { w: 768, h: 1024, l: "768" }, { w: 390, h: 844, l: "390" }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.waitForTimeout(250);
    vps.push({ label: vp.l, ...(await checkViewport(page, `vp_${vp.l}`)) });
    if (vp.w === 390) await page.screenshot({ path: path.join(OUT_DIR, "07_Mobile_View.png"), fullPage: false });
  }

  const heapMb = await page.evaluate(() =>
    performance.memory ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
  );

  const evidence = { executed_at: new Date().toISOString(), navPerf, heapMb, checks, vps, errors, failedRequests, overflowIssues };
  fs.writeFileSync(path.join(OUT_DIR, "ultimate_playwright_results.json"), JSON.stringify(evidence, null, 2), "utf-8");
  console.log(JSON.stringify(evidence, null, 2));
  if (!Object.values(checks).every(Boolean) || errors.length > 0 || failedRequests.length > 0 || overflowIssues.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
