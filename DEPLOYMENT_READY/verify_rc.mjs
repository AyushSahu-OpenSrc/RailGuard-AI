import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PW_CORE_PATH ||
    path.join(process.env.LOCALAPPDATA, "railguard-tools", "pw-runner", "node_modules", "playwright-core"),
);

const FRONTEND_URL = process.env.FRONTEND_URL || "http://127.0.0.1:5173";
const OUT_DIR = path.resolve(process.env.OUT_DIR || "./DEPLOYMENT_READY");
const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL || "";
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD || "";
const REVIEWER_EMAIL = process.env.QA_REVIEWER_EMAIL || "";
const REVIEWER_PASSWORD = process.env.QA_REVIEWER_PASSWORD || "";
const ANALYST_EMAIL = process.env.QA_ANALYST_EMAIL || "";
const ANALYST_PASSWORD = process.env.QA_ANALYST_PASSWORD || "";

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error("Set QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD environment variables before running.");
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const errors = [];
const failedRequests = [];
const overflowIssues = [];
const checks = {
  noPhase09LabelOnLogin: false,
  noPhase07LabelOnImports: false,
  analystHidesAdminTabs: false,
  reviewerHidesAdminTabs: false,
  adminSeesAllTabs: false,
  mlPopulatedOnLargeBatch: false,
  mlBatchSwitchClearsStaleModel: false,
  agentsAll7NonSkipped: false,
  agentsBatchSwitchClearsStaleWorkflow: false,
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
  // Optional Role 1: Analyst
  if (ANALYST_EMAIL && ANALYST_PASSWORD) {
    const aCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const aPage = await aCtx.newPage();
    await aPage.goto(FRONTEND_URL, { waitUntil: "networkidle" });
    await aPage.getByRole("button", { name: /open workspace login/i }).click();
    await aPage.getByRole("button", { name: /sign in securely/i }).waitFor({ timeout: 10000 });
    checks.noPhase09LabelOnLogin = !/Phase 09/i.test(await aPage.locator("body").innerText());
    await aPage.screenshot({ path: path.join(OUT_DIR, "02_Login.png"), fullPage: false });
    await aPage.getByLabel(/email address/i).fill(ANALYST_EMAIL);
    await aPage.getByLabel(/^password$/i).fill(ANALYST_PASSWORD);
    await aPage.getByRole("button", { name: /sign in securely/i }).click();
    await aPage.getByText(/RailGuard Command Center/i).waitFor({ timeout: 15000 });
    const aNav = aPage.locator('nav[aria-label="Primary navigation"]');
    checks.analystHidesAdminTabs =
      (await aNav.getByRole("button", { name: /^access management$/i }).count()) === 0 &&
      (await aNav.getByRole("button", { name: /^audit log$/i }).count()) === 0;
    await aCtx.close();
  }

  // Optional Role 2: Reviewer
  if (REVIEWER_EMAIL && REVIEWER_PASSWORD) {
    const rCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const rPage = await rCtx.newPage();
    await rPage.goto(FRONTEND_URL, { waitUntil: "networkidle" });
    await rPage.getByRole("button", { name: /open workspace login/i }).click();
    await rPage.getByLabel(/email address/i).fill(REVIEWER_EMAIL);
    await rPage.getByLabel(/^password$/i).fill(REVIEWER_PASSWORD);
    await rPage.getByRole("button", { name: /sign in securely/i }).click();
    await rPage.getByText(/RailGuard Command Center/i).waitFor({ timeout: 15000 });
    const rNav = rPage.locator('nav[aria-label="Primary navigation"]');
    checks.reviewerHidesAdminTabs =
      (await rNav.getByRole("button", { name: /^access management$/i }).count()) === 0;
    await rCtx.close();
  }

  // Admin E2E Verification
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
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
  await page.getByText(/Intelligent Defect Growth Propagation Analysis/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(OUT_DIR, "01_Landing_Page.png"), fullPage: true });
  await page.getByRole("button", { name: /open workspace login/i }).click();
  await page.getByLabel(/email address/i).fill(ADMIN_EMAIL);
  await page.getByLabel(/^password$/i).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: /sign in securely/i }).click();

  await page.getByText(/Interactive Synthetic Network Topology/i).waitFor({ timeout: 15000 });
  const nav = page.locator('nav[aria-label="Primary navigation"]');
  checks.adminSeesAllTabs =
    (await nav.getByRole("button", { name: /^access management$/i }).count()) === 1 &&
    (await nav.getByRole("button", { name: /^audit log$/i }).count()) === 1;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "03_Command_Center.png"), fullPage: true });

  // Inspection History
  await nav.getByRole("button", { name: /^inspection history$/i }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, "06_Inspection_History.png"), fullPage: false });

  // Import & Validation (no Phase 07 label)
  await nav.getByRole("button", { name: /^import & validation$/i }).click();
  await page.waitForTimeout(300);
  checks.noPhase07LabelOnImports = !/Phase 07/i.test(await page.locator("body").innerText());

  // Growth Analytics (Trends)
  await nav.getByRole("button", { name: /^trend analysis$/i }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "07_Growth_Analytics.png"), fullPage: false });

  // Populated ML Predictions (capture populated LARGE batch FIRST, then test stale-clear!)
  await nav.getByRole("button", { name: /^ml predictions$/i }).click();
  await page.getByText(/5× Asset-Grouped/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  checks.mlPopulatedOnLargeBatch = /MDL-F1BE3E12/.test(await page.locator("main").innerText());
  await page.screenshot({ path: path.join(OUT_DIR, "08_ML_Forecasting.png"), fullPage: true });

  const mlBatchSel = page.locator("label", { hasText: /Dataset Batch/i }).locator("select");
  const smallOpt = await mlBatchSel.locator("option", { hasText: /SMALL/i }).first().getAttribute("value");
  if (smallOpt) {
    await mlBatchSel.selectOption(smallOpt);
    await page.waitForTimeout(250);
    checks.mlBatchSwitchClearsStaleModel = !(await page.locator("main").innerText()).includes("MDL-F1BE3E12");
    const largeOpt = await mlBatchSel.locator("option", { hasText: /LARGE/i }).first().getAttribute("value");
    if (largeOpt) await mlBatchSel.selectOption(largeOpt);
  }

  // AI Research Agents (ALL 7/7 non-SKIPPED on LARGE batch!)
  await nav.getByRole("button", { name: /^ai research agents$/i }).click();
  await page.getByText(/Interconnected Multi-Agent Orchestration Map/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(350);
  checks.agentsAll7NonSkipped = !/SKIPPED/.test(await page.locator("main").innerText());
  await page.screenshot({ path: path.join(OUT_DIR, "10_AI_Agents.png"), fullPage: true });

  const agBatchSel = page.locator("label", { hasText: /Dataset Batch/i }).locator("select");
  const agSmallOpt = await agBatchSel.locator("option", { hasText: /SMALL/i }).first().getAttribute("value");
  if (agSmallOpt) {
    await agBatchSel.selectOption(agSmallOpt);
    await page.waitForTimeout(250);
    checks.agentsBatchSwitchClearsStaleWorkflow = !(await page.locator("main").innerText()).includes("AGT-7EB06CAA");
    const agLargeOpt = await agBatchSel.locator("option", { hasText: /LARGE/i }).first().getAttribute("value");
    if (agLargeOpt) await agBatchSel.selectOption(agLargeOpt);
  }

  // Digital Twin
  await nav.getByRole("button", { name: /^digital twin 3d$/i }).click();
  await page.getByRole("button", { name: /Cross-Section/i }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT_DIR, "09_Digital_Twin.png"), fullPage: false });

  // Reports & PDF Download
  await nav.getByRole("button", { name: /^reports & reviews$/i }).click();
  await page.waitForTimeout(350);
  const pdfBtn = page.getByRole("button", { name: /pdf/i }).first();
  if ((await pdfBtn.count()) > 0) {
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }),
      pdfBtn.click(),
    ]);
    const p = await dl.path();
    checks.downloadPdfOk = Boolean(p && fs.statSync(p).size > 20000);
  }
  await page.screenshot({ path: path.join(OUT_DIR, "12_Reports.png"), fullPage: false });

  // 10-Step Guided Demo continuity
  await nav.getByRole("button", { name: /^help & guided demo$/i }).click();
  await page.getByRole("button", { name: /^Start Guided Demo$/i }).click();
  await page.getByText(/Guided Demo · Step 1 \/ 10/i).waitFor({ timeout: 15000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT_DIR, "11_Guided_Demo.png"), fullPage: false });
  for (let s = 2; s <= 10; s++) {
    await page.getByRole("button", { name: /Next Step →/i }).click();
    await page.getByText(new RegExp(`Guided Demo · Step ${s} / 10`, "i")).waitFor({ timeout: 15000 });
  }
  checks.guidedDemoAll10Steps = true;
  await page.getByRole("button", { name: /Finish Tour/i }).click();

  // 5-viewport responsive sweep
  const vps = [];
  for (const vp of [
    { w: 1920, h: 1080, l: "1920" },
    { w: 1440, h: 900, l: "1440" },
    { w: 1366, h: 768, l: "1366" },
    { w: 768, h: 1024, l: "768" },
    { w: 390, h: 844, l: "390" },
  ]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.waitForTimeout(250);
    vps.push({ label: vp.l, ...(await checkViewport(page, `vp_${vp.l}`)) });
    if (vp.w === 390) {
      await page.screenshot({ path: path.join(OUT_DIR, "14_Mobile_View.png"), fullPage: false });
    }
  }

  const evidence = {
    executed_at: new Date().toISOString(),
    frontend_url: FRONTEND_URL,
    checks,
    vps,
    errors,
    failedRequests,
    overflowIssues,
  };
  fs.writeFileSync(path.join(OUT_DIR, "playwright_results.json"), JSON.stringify(evidence, null, 2), "utf-8");
  console.log(JSON.stringify(evidence, null, 2));
  if (!Object.values(checks).every(Boolean) || errors.length > 0 || failedRequests.length > 0 || overflowIssues.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
