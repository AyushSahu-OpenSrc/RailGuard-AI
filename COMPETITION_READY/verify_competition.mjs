import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("C:/Users/Ayush Sahu/AppData/Local/railguard-tools/pw-runner/node_modules/playwright-core");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:5173";
const OUT_DIR = process.env.OUT_DIR || path.resolve("COMPETITION_READY");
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

  // 3. 12-Step Signature Judge Mode — "FROM HIDDEN DEFECT TO MAINTENANCE DECISION"
  await page.getByRole("button", { name: "Judge Mode", exact: true }).click();
  await page.getByTestId("judge-walkthrough-dock").waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  const expectedBatch = (await page.getByTestId("judge-batch-badge").textContent())?.trim() || "";
  const judgeSteps = [];
  for (let s = 1; s <= 12; s++) {
    const indicator = (await page.getByTestId("judge-step-indicator").textContent())?.trim();
    const heading = (await page.locator("header h1").textContent())?.trim() || "";
    const batchBadge = (await page.getByTestId("judge-batch-badge").textContent().catch(() => ""))?.trim();
    judgeSteps.push({ step: s, indicator, heading, batchBadge });
    if (s === 6) {
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(OUT_DIR, "03_Judge_Mode_12Step.png") });
    }
    if (s < 12) {
      await page.getByRole("button", { name: "Next →" }).click();
      await page.waitForTimeout(350);
    }
  }
  const judgeAll12ExactVerified =
    judgeSteps.length === 12 &&
    Boolean(expectedBatch) &&
    judgeSteps.every((st) => st.indicator === `${st.step} / 12` && st.batchBadge === expectedBatch);
  await page.getByRole("button", { name: "Finish ✓" }).click();

  // 4. Evidence Explorer -> Exact Cycle Handoff to Dual 3D Digital Twin
  await page.getByRole("button", { name: "Evidence Explorer", exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByRole("tab", { name: "Research Replay" }).click();
  await page.waitForTimeout(400);
  const slider = page.getByLabel("Replay cycle slider");
  await slider.fill("2");
  await page.waitForTimeout(250);
  const replaySnapshotText = (await page.textContent("main")) || "";
  const runCodeMatch = replaySnapshotText.match(/RUN-[A-Z0-9]+-[A-Z]+-\d+/);
  const expectedCycleRunCode = runCodeMatch ? runCodeMatch[0] : "";
  await page.screenshot({ path: path.join(OUT_DIR, "04_Evidence_Replay.png"), fullPage: true });
  await page.getByRole("button", { name: /Open Cycle 3 in Dual 3D Twin/i }).click();
  await page.getByTestId("twin-dual-viewports").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  const twinRoot = page.locator('[data-judge-target="digital_twin"]');
  const twinActiveRunCode = await twinRoot.getAttribute("data-active-run-code");
  const exactCycleHandoffOk =
    Boolean(expectedCycleRunCode) && twinActiveRunCode === expectedCycleRunCode;

  // 5. Dual Synchronized 3D Camera Drag + Wheel Zoom Check
  const baseVp = page.getByTestId("twin-viewport-baseline");
  const currVp = page.getByTestId("twin-viewport-current");
  const camBeforeBase = await baseVp.getAttribute("data-cam-pos");
  const box = await baseVp.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 85, box.y + box.height * 0.5 - 30, { steps: 8 });
    await page.mouse.up();
    await page.mouse.wheel(0, -160);
  }
  await page.waitForTimeout(1600);
  const camAfterBase = await baseVp.getAttribute("data-cam-pos");
  const camAfterCurr = await currVp.getAttribute("data-cam-pos");
  const dual3dCameraSyncExact =
    Boolean(camBeforeBase && camAfterBase && camAfterCurr) &&
    camBeforeBase !== camAfterBase &&
    camAfterBase === camAfterCurr;
  await page.screenshot({ path: path.join(OUT_DIR, "05_Dual_3D_Twin.png"), fullPage: true });

  // 6. ML Predictions + LIVE Backend Sensitivity Lab
  await page.getByRole("button", { name: "ML Predictions", exact: true }).click();
  await page.waitForTimeout(800);
  await page.getByRole("tab", { name: "Robustness Lab" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Run Sensitivity Lab" }).click();
  await page.getByText(/Missing Observation Sweep/i).waitFor({ timeout: 60000 });
  await page.waitForTimeout(400);
  const sensitivityBody = (await page.textContent("main")) || "";
  const sensitivityLabComputed =
    sensitivityBody.includes("0%") &&
    sensitivityBody.includes("30%") &&
    sensitivityBody.includes("Chronological Temporal Holdout");
  await page.screenshot({ path: path.join(OUT_DIR, "06_Sensitivity_Lab.png"), fullPage: true });

  // Capture active model code
  let selectedModelCode = null;
  const mlSelects = page.locator("main select");
  for (let i = 0; i < (await mlSelects.count()); i++) {
    const txt = await mlSelects.nth(i).locator("option:checked").textContent().catch(() => "");
    const m = txt?.match(/MDL-[A-Z0-9]+/);
    if (m) selectedModelCode = m[0];
  }

  // 7. Maintenance Decision What-If Simulator
  await page.getByRole("button", { name: "Decision Simulator", exact: true }).click();
  await page.locator('[data-judge-target="simulator"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  const simulatorBody = (await page.textContent("main")) || "";
  const simulatorWorks =
    simulatorBody.includes("Traffic Loading Proxy") &&
    simulatorBody.includes("Prioritized Human Review Queue");
  await page.screenshot({ path: path.join(OUT_DIR, "07_Decision_Simulator.png"), fullPage: true });

  // 8. AI Research Agents — 7 distinct nodes & real statuses
  await page.getByRole("button", { name: "AI Research Agents", exact: true }).click();
  await page.locator("[data-agent-node]").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  const agentNodes = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-agent-node]")).map((el) => ({
      name: el.getAttribute("data-agent-node"),
      status: el.getAttribute("data-agent-status"),
    })),
  );
  const sevenDistinctAgentsExact =
    new Set(agentNodes.map((n) => n.name)).size === 7 &&
    agentNodes.length === 7 &&
    agentNodes.every((n) => n.status && n.status !== "SKIPPED");
  const wfMatch = (await page.textContent("main"))?.match(/AGT-[A-Z0-9]+/);
  const selectedWorkflowCode = wfMatch ? wfMatch[0] : null;
  await page.screenshot({ path: path.join(OUT_DIR, "08_AI_Agents.png"), fullPage: true });

  // 9. Reports Console + EXACT PDF identifiers check
  await page.getByRole("button", { name: "Reports & Reviews", exact: true }).click();
  await page.waitForTimeout(800);
  const reportSearchVal = await page.getByPlaceholder(/search/i).first().inputValue().catch(() => "");
  const reportsNoStaleSearch = reportSearchVal === "";
  await page.screenshot({ path: path.join(OUT_DIR, "09_Reports_Console.png"), fullPage: true });

  let pdfExactIdentifiersOk = false;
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
    const hasExactBatch = expectedBatch ? pdfText.includes(expectedBatch) : pdfText.includes("SYN-");
    const hasExactModel = selectedModelCode ? pdfText.includes(selectedModelCode) : false;
    const hasExactWorkflow = selectedWorkflowCode ? pdfText.includes(selectedWorkflowCode) : false;
    const noSkipped = !/Historical Comparison\s*SKIPPED/i.test(pdfText);
    pdfExactIdentifiersOk = hasExactBatch && hasExactModel && hasExactWorkflow && noSkipped;
    pdfCheckDetail = {
      filename: download.suggestedFilename(),
      pdfSizeBytes: fs.statSync(pdfPath).size,
      expectedBatch,
      selectedModelCode,
      selectedWorkflowCode,
      hasExactBatch,
      hasExactModel,
      hasExactWorkflow,
      noSkipped,
    };
  }

  // 10. Eight Responsive Viewports (1920, 1440, 1366, 1024, 768, 430, 390, 360)
  const vps = [];
  const overflowIssues = [];
  for (const vp of [
    { label: "1920", width: 1920, height: 1080 },
    { label: "1440", width: 1440, height: 900 },
    { label: "1366", width: 1366, height: 768 },
    { label: "1024", width: 1024, height: 768 },
    { label: "768", width: 768, height: 1024 },
    { label: "430", width: 430, height: 932 },
    { label: "390", width: 390, height: 844 },
    { label: "360", width: 360, height: 800 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(240);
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
      await page.screenshot({ path: path.join(OUT_DIR, "10_Mobile_390.png"), fullPage: false });
    }
  }

  const checks = {
    landingShowsReact18,
    sessionRestoredAfterRefresh,
    judgeAll12ExactVerified,
    exactCycleHandoffOk,
    dual3dCameraSyncExact,
    sensitivityLabComputed,
    simulatorWorks,
    sevenDistinctAgentsExact,
    reportsNoStaleSearch,
    pdfExactIdentifiersOk,
    noConsoleErrors: errors.length === 0,
    noOverflowAcross8Viewports: overflowIssues.length === 0,
  };

  const result = {
    executed_at: new Date().toISOString(),
    total_checks: Object.keys(checks).length,
    passed_checks: Object.values(checks).filter(Boolean).length,
    navPerf,
    cameraSyncTelemetry: { camBeforeBase, camAfterBase, camAfterCurr },
    exactCycleHandoff: { expectedCycleRunCode, twinActiveRunCode },
    expectedBatch,
    selectedModelCode,
    selectedWorkflowCode,
    agentNodes,
    judgeSteps,
    pdfCheckDetail,
    checks,
    vps,
    errors,
    expectedAuthProbeErrors,
    failedRequests,
    overflowIssues,
  };

  fs.writeFileSync(path.join(OUT_DIR, "competition_playwright_results.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
  if (Object.values(checks).some((v) => !v)) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
