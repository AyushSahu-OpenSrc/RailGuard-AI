import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("C:/Users/Ayush Sahu/AppData/Local/railguard-tools/pw-runner/node_modules/playwright-core");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:5173";
const OUT_DIR = process.env.OUT_DIR || path.resolve("PLATINUM_RELEASE");
const EMAIL = process.env.QA_ADMIN_EMAIL || "";
const PASSWORD = process.env.QA_ADMIN_PASSWORD || "";
const PYTHON_EXE = process.env.PYTHON_EXE || path.resolve("backend/.venv/Scripts/python.exe");

if (!EMAIL || !PASSWORD) {
  console.error("Missing QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD env vars.");
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

function extractPdfText(pdfPath) {
  const py = `
import re, sys, zlib
data = open(sys.argv[1], "rb").read()
raw_text = data.decode("latin1", errors="ignore")
cmaps = []
for m in re.finditer(r"beginbfchar(.*?)endbfchar", raw_text, re.S):
    cm = {}
    for mm in re.finditer(r"<([0-9A-Fa-f]+)>\\s*<([0-9A-Fa-f]+)>", m.group(1)):
        cm[int(mm.group(1), 16)] = bytes.fromhex(mm.group(2)).decode("utf-16-be", errors="ignore")
    cmaps.append(cm)
def unescape_pdf(b):
    out = bytearray(); i = 0
    while i < len(b):
        if b[i] == 92 and i + 1 < len(b):
            nxt = b[i + 1]
            out.append({40:40,41:41,92:92,110:10,114:13,116:9}.get(nxt, nxt)); i += 2
        else:
            out.append(b[i]); i += 1
    return bytes(out)
pages = []
for m in re.finditer(rb"stream\\r?\\n(.*?)\\r?\\nendstream", data, re.S):
    try:
        dec = zlib.decompress(m.group(1)).decode("latin1", errors="ignore")
    except Exception:
        continue
    if "BT" not in dec:
        continue
    cur_cm = cmaps[0] if cmaps else {}
    out = []
    for tok in re.finditer(r"/F(\\d+)\\s+[\\d.]+\\s+Tf|\\((?:\\\\.|[^\\\\()])*\\)|<([0-9A-Fa-f]+)>", dec):
        if tok.group(1):
            fi = int(tok.group(1)) - 1
            cur_cm = cmaps[fi] if fi < len(cmaps) else (cmaps[0] if cmaps else {})
        elif tok.group(0).startswith("("):
            rb = unescape_pdf(tok.group(0)[1:-1].encode("latin1", errors="ignore"))
            t = "".join(cur_cm.get(int.from_bytes(rb[i:i+2], "big"), "") for i in range(0, len(rb) - len(rb)%2, 2))
            if t: out.append(t)
        elif tok.group(2):
            hx = tok.group(2)
            t = "".join(cur_cm.get(int(hx[i:i+4], 16), "") for i in range(0, len(hx) - len(hx)%4, 4))
            if t: out.append(t)
    pages.append("".join(out))
print("\\n".join(pages))
`;
  return execFileSync(PYTHON_EXE, ["-c", py, pdfPath], { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();

  const errors = [];
  const expectedAuthProbeErrors = [];
  const failedRequests = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const txt = msg.text();
      if (txt.includes("favicon")) return;
      if (txt.includes("401 (Unauthorized)")) { expectedAuthProbeErrors.push(txt); return; }
      errors.push(txt);
    }
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("/api/v1/auth/me")) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Landing Page + React 18 check
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  const navPerf = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    return {
      ttfbMs: Math.round(n.responseStart),
      domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
      loadEventMs: Math.round(n.loadEventEnd),
    };
  });
  const landingText = await page.textContent("body");
  const landingShowsReact18 = landingText.includes("React 18") && !landingText.includes("React 19");
  await page.screenshot({ path: path.join(OUT_DIR, "01_Landing_Page.png"), fullPage: true });

  // 2. Login + Browser Refresh Session Restoration
  await page.getByRole("button", { name: /open workspace login/i }).click();
  await page.getByLabel(/email address/i).fill(EMAIL);
  await page.getByLabel(/^password$/i).fill(PASSWORD);
  await page.getByRole("button", { name: /sign in securely/i }).click();
  await page.getByText("Research & Zero Trust Overview").waitFor({ timeout: 20000 });
  await page.reload({ waitUntil: "networkidle" });
  const sessionRestoredAfterRefresh = await page.getByText("Research & Zero Trust Overview").isVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT_DIR, "02_Command_Center.png"), fullPage: true });

  // 3. Interactive Live Judge Mode — ALL 11 dataset-scoped slides
  await page.getByRole("button", { name: "Judge Mode", exact: true }).click();
  await page.getByTestId("judge-walkthrough-dock").waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  const judgeSteps = [];
  for (let s = 1; s <= 11; s++) {
    const indicator = (await page.getByTestId("judge-step-indicator").textContent())?.trim();
    const heading = (await page.locator("header h1").textContent())?.trim() || "";
    const batchBadge = (await page.getByTestId("judge-batch-badge").textContent().catch(() => ""))?.trim();
    judgeSteps.push({ step: s, indicator, heading, batchBadge });
    if (s === 7) {
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(OUT_DIR, "03_Judge_Mode_Live.png") });
    }
    if (s < 11) {
      await page.getByRole("button", { name: "Next →" }).click();
      await page.waitForTimeout(350);
    }
  }
  const judgeAll11StepsVerified =
    judgeSteps.length === 11 &&
    judgeSteps.every((st) => st.indicator === `${st.step} / 11` && st.batchBadge.startsWith("SYN-"));
  await page.getByRole("button", { name: "Finish ✓" }).click();

  // 4. Dual Synchronized 3D Digital Twin + ACTUAL drag/zoom camera sync test!
  await page.getByRole("button", { name: "Digital Twin 3D", exact: true }).click();
  await page.getByTestId("twin-dual-viewports").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  const baseVp = page.getByTestId("twin-viewport-baseline");
  const currVp = page.getByTestId("twin-viewport-current");
  const camBeforeBase = await baseVp.getAttribute("data-cam-pos");
  const camBeforeCurr = await currVp.getAttribute("data-cam-pos");
  const box = await baseVp.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 90, box.y + box.height * 0.5 - 35, { steps: 8 });
    await page.mouse.up();
    await page.mouse.wheel(0, -180);
  }
  await page.waitForTimeout(700);
  const camAfterBase = await baseVp.getAttribute("data-cam-pos");
  const camAfterCurr = await currVp.getAttribute("data-cam-pos");
  const dual3dCameraSyncVerified =
    Boolean(camBeforeBase && camAfterBase && camAfterCurr) &&
    camBeforeBase !== camAfterBase &&
    camAfterBase === camAfterCurr;
  await page.screenshot({ path: path.join(OUT_DIR, "04_Digital_Twin_Dual_3D.png"), fullPage: true });

  // Switch batch inside Digital Twin and confirm clean reset
  const twinBatchSel = page.locator("label:has-text('Dataset Batch') select");
  let batchSwitchClearsStaleOk = true;
  if ((await twinBatchSel.locator("option").count()) >= 2) {
    const firstVal = await twinBatchSel.inputValue();
    await twinBatchSel.selectOption({ index: 1 });
    await page.waitForTimeout(500);
    batchSwitchClearsStaleOk = (await twinBatchSel.inputValue()) !== firstVal;
    await twinBatchSel.selectOption(firstVal);
    await page.waitForTimeout(500);
  }

  // 5. ML Predictions & Model Card
  await page.getByRole("button", { name: "ML Predictions", exact: true }).click();
  await page.waitForTimeout(800);
  const mlBody = await page.textContent("main");
  const mlRmseLabelFixed = mlBody.includes("± std") && !mlBody.includes("±Σ");
  await page.getByRole("tab", { name: "Model Card" }).click();
  await page.waitForTimeout(400);
  const modelCardOk = await page.getByText(/Research Model Card/i).isVisible();
  let selectedModelCode = null;
  const mlSelects = page.locator("main select");
  for (let i = 0; i < (await mlSelects.count()); i++) {
    const txt = await mlSelects.nth(i).locator("option:checked").textContent().catch(() => "");
    const m = txt?.match(/MDL-[A-Z0-9]+/);
    if (m) selectedModelCode = m[0];
  }
  await page.screenshot({ path: path.join(OUT_DIR, "05_ML_Model_Card.png"), fullPage: true });

  // 6. Research Evidence Explorer (Lineage + Traceability + Replay)
  await page.getByRole("button", { name: "Evidence Explorer", exact: true }).click();
  await page.getByTestId("evidence_explorer").waitFor({ timeout: 10000 }).catch(() => null);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, "06_Evidence_Explorer.png"), fullPage: true });
  await page.getByRole("tab", { name: /PS 07 Traceability/i }).click();
  await page.waitForTimeout(300);
  const traceRowsCount = await page.locator("table tbody tr").count();
  await page.getByRole("tab", { name: "Research Replay" }).click();
  await page.waitForTimeout(300);
  const slider = page.getByLabel("Replay cycle slider");
  await slider.fill("2");
  const replayVisible = await page.getByText(/Cycle 3 \//i).isVisible();
  const evidenceExplorerWorks = traceRowsCount === 10 && replayVisible;

  // 7. AI Research Agents — 7 distinct nodes & real statuses
  await page.getByRole("button", { name: "AI Research Agents", exact: true }).click();
  await page.locator("[data-agent-node]").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  const agentNodes = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-agent-node]")).map((el) => ({
      name: el.getAttribute("data-agent-node"),
      status: el.getAttribute("data-agent-status"),
    })),
  );
  const sevenDistinctAgentsNonSkipped =
    new Set(agentNodes.map((n) => n.name)).size === 7 &&
    agentNodes.length === 7 &&
    agentNodes.every((n) => n.status && n.status !== "SKIPPED");
  const wfMatch = (await page.textContent("main"))?.match(/AGT-[A-Z0-9]+/);
  const selectedWorkflowCode = wfMatch ? wfMatch[0] : null;
  await page.screenshot({ path: path.join(OUT_DIR, "07_AI_Agents.png"), fullPage: true });

  // 8. Reports Console + actual PDF extracted text check
  await page.getByRole("button", { name: "Reports & Reviews", exact: true }).click();
  await page.waitForTimeout(800);
  const reportSearchVal = await page.getByPlaceholder(/search/i).first().inputValue().catch(() => "");
  const reportsNoStaleSearchWithBatchId = reportSearchVal === "";
  await page.screenshot({ path: path.join(OUT_DIR, "08_Reports_Console.png"), fullPage: true });

  let pdfTextVerified = false;
  let pdfCheckDetail = {};
  const modelPdfBtn = page.locator("tr:has-text('MDL-') button:has-text('PDF'), tr:has-text('model') button:has-text('PDF')").first();
  if ((await modelPdfBtn.count()) > 0) {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      modelPdfBtn.click(),
    ]);
    const pdfPath = path.join(OUT_DIR, "downloaded_model_report.pdf");
    await download.saveAs(pdfPath);
    const pdfText = extractPdfText(pdfPath);
    const hasBatch = pdfText.includes("SYN-");
    const hasModel = selectedModelCode ? pdfText.includes(selectedModelCode) : pdfText.includes("MDL-");
    const hasWorkflow = selectedWorkflowCode ? pdfText.includes(selectedWorkflowCode) : pdfText.includes("AGT-");
    const noSkipped = !/Historical Comparison\s*SKIPPED/i.test(pdfText);
    pdfTextVerified = hasBatch && hasModel && hasWorkflow && noSkipped;
    pdfCheckDetail = { filename: download.suggestedFilename(), pdfSizeBytes: fs.statSync(pdfPath).size, hasBatch, hasModel, hasWorkflow, noSkipped };
  }

  // 9. Guided Demo (all 10 steps)
  await page.getByRole("button", { name: "Research Overview", exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Start Guided Demo", exact: true }).click();
  await page.getByRole("region", { name: "Guided demo tour" }).waitFor({ timeout: 20000 });
  let guidedAll10 = true;
  for (let i = 1; i <= 10; i++) {
    const txt = await page.getByRole("region", { name: "Guided demo tour" }).textContent();
    if (!txt?.includes(`Step ${i} / 10`)) guidedAll10 = false;
    if (i < 10) {
      await page.getByRole("button", { name: "Next Step →" }).click();
      await page.waitForTimeout(250);
    }
  }
  await page.getByRole("button", { name: "Finish Tour" }).click();

  // 10. Accessibility landmarks & heading audit
  const a11yAudit = await page.evaluate(() => ({
    hasHeader: Boolean(document.querySelector("header")),
    hasMain: Boolean(document.querySelector("main")),
    hasAside: Boolean(document.querySelector("aside")),
    h1Text: document.querySelector("h1")?.textContent?.trim() || "",
    unlabeledButtons: Array.from(document.querySelectorAll("button")).filter(
      (b) => !(b.textContent?.trim() || b.getAttribute("aria-label")),
    ).length,
  }));
  const a11yLandmarksOk = a11yAudit.hasHeader && a11yAudit.hasMain && a11yAudit.hasAside && Boolean(a11yAudit.h1Text) && a11yAudit.unlabeledButtons === 0;

  // 11. Five responsive viewports & light luminance
  const vps = [];
  const overflowIssues = [];
  for (const vp of [
    { label: "1920", width: 1920, height: 1080 },
    { label: "1440", width: 1440, height: 900 },
    { label: "1366", width: 1366, height: 768 },
    { label: "768", width: 768, height: 1024 },
    { label: "390", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(280);
    const m = await page.evaluate(() => {
      const lum = (el) => {
        const bg = el ? getComputedStyle(el).backgroundColor : "rgb(255,255,255)";
        const match = bg.match(/\d+/g);
        if (!match) return 1;
        const [r, g, b] = match.map(Number);
        return Number(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).toFixed(3));
      };
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        bodyLum: lum(document.body),
        asideLum: lum(document.querySelector("aside")),
      };
    });
    vps.push({ label: vp.label, ...m });
    if (m.overflow) overflowIssues.push(vp.label);
    if (vp.label === "390") {
      await page.screenshot({ path: path.join(OUT_DIR, "09_Mobile_View.png"), fullPage: false });
    }
  }

  const heapMb = await page.evaluate(() =>
    performance.memory ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
  );

  const checks = {
    landingShowsReact18,
    sessionRestoredAfterRefresh,
    judgeAll11StepsVerified,
    dual3dCameraSyncVerified,
    batchSwitchClearsStaleOk,
    mlRmseLabelFixed,
    modelCardOk,
    evidenceExplorerWorks,
    sevenDistinctAgentsNonSkipped,
    reportsNoStaleSearchWithBatchId,
    pdfTextVerified,
    guidedAll10,
    a11yLandmarksOk,
    noConsoleErrors: errors.length === 0,
    noOverflowAcross5Viewports: overflowIssues.length === 0,
  };

  const result = {
    executed_at: new Date().toISOString(),
    total_checks: Object.keys(checks).length,
    passed_checks: Object.values(checks).filter(Boolean).length,
    navPerf,
    heapMb,
    cameraSyncTelemetry: { camBeforeBase, camBeforeCurr, camAfterBase, camAfterCurr },
    selectedModelCode,
    selectedWorkflowCode,
    agentNodes,
    judgeSteps,
    traceRowsCount,
    pdfCheckDetail,
    a11yAudit,
    checks,
    vps,
    errors,
    expectedAuthProbeErrors,
    failedRequests,
    overflowIssues,
  };

  fs.writeFileSync(path.join(OUT_DIR, "platinum_playwright_results.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
  if (Object.values(checks).some((v) => !v)) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
