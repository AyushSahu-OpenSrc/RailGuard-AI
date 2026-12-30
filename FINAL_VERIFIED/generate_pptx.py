"""Generate an editable 12-slide RailGuard AI presentation (.pptx) with real screenshots."""

from __future__ import annotations

import os

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.join(ROOT, "RailGuard_AI_Presentation.pptx")

BG = RGBColor(0xF4, 0xF8, 0xFF)
PRIMARY = RGBColor(0x25, 0x63, 0xEB)
INK = RGBColor(0x1E, 0x29, 0x3B)
MUTED = RGBColor(0x64, 0x74, 0x8B)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xBF, 0xDB, 0xFE)

SLIDES: list[tuple[str, str, list[str], str | None]] = [
    (
        "RailGuard AI — PS 07",
        "Defect Growth Propagation Analysis in Rails and Welds",
        [
            "Full-stack Zero Trust research prototype for run-on-run USFD inspection analysis.",
            "Synthetic dimensionless data only — advisory human-reviewed outputs (no RDSO claim).",
            "Stack: React 18.3 · Vite 8.4 · Three.js 0.188 · FastAPI · SQLAlchemy 2 · Alembic 0001–0007.",
        ],
        "01_Landing_Page.png",
    ),
    (
        "02 · Railway Problem (PS 07)",
        "Why Run-on-Run USFD Defect Analysis Matters",
        [
            "Ultrasonic Flaw Detection (USFD) generates repeated longitudinal records across rails and welds.",
            "Manual spreadsheet comparisons struggle with subtle crack growth, missing logs, and ambiguous matches.",
            "Engineers need traceable historical evolution, honest uncertainty, and human-reviewed prioritization.",
        ],
        "02_Command_Center.png",
    ),
    (
        "03 · Existing System Limitations",
        "Gaps in Conventional USFD Research Workflows",
        [
            "Silent imputation of missing values hides real inspection gaps.",
            "Ungrouped ML train/test splits leak virtual asset identity and inflate reported accuracy.",
            "Black-box outputs lack provenance hashes, audit chains, and mandatory human approval gates.",
        ],
        None,
    ),
    (
        "04 · Proposed Solution",
        "End-to-End Human-Reviewed Research Platform",
        [
            "Unified Command Center, Asset Registry, Historical Imports, Comparison, Trends & ML.",
            "Dual Synchronized 3D Digital Twin, 7 Deterministic Agents & Research Evidence Explorer.",
            "Watermarked Unicode PDF, formula-neutralized CSV, and structured JSON report exports.",
        ],
        "02_Command_Center.png",
    ),
    (
        "05 · System Architecture & Zero Trust",
        "Defense-in-Depth Without Paid APIs",
        [
            "Argon2id password hashing, HttpOnly session cookies, CSRF tokens & optional TOTP MFA.",
            "Least-privilege RBAC + division/clearance ABAC evaluated server-side on every endpoint.",
            "SHA-256 hash-chained tamper-evident audit logging & Alembic migrations 0001–0007.",
        ],
        "09_Reports_Console.png",
    ),
    (
        "06 · USFD Defect Matching",
        "Exact, Greedy & Optimal Hungarian Linkage",
        [
            "Associates baseline and target inspection runs using chainage tolerance & attribute similarity.",
            "Flags competing proximity candidates as AMBIGUOUS for human adjudication.",
            "Reports synthetic precision, recall, F1-score, and unmatched rates transparently.",
        ],
        "04_Evidence_Replay.png",
    ),
    (
        "07 · ML Methodology & Robustness",
        "Asset-Grouped, Temporal & Rolling-Origin Validation",
        [
            "5× repeated asset-grouped 60/20/20 splits; validation-only model selection (no test peeking).",
            "Live sensitivity sweeps: 0–30% missingness, noise, outliers, duplicates & sparse histories.",
            "Honest temporal holdout shows Naive Persistence (RMSE 5.76) outperforming ML on latest step.",
        ],
        "06_Sensitivity_Lab.png",
    ),
    (
        "08 · Dual Synchronized 3D Digital Twin",
        "Baseline vs Selected Metallic Studio Viewports",
        [
            "Two independent Three.js WebGL canvases with bidirectional OrbitControls camera sync.",
            "RoomEnvironment reflections, soft PCF shadows, X-Ray/Solid steel & Cross-Section presets.",
            "Exact inspection cycle handoff from Evidence Replay with 0.5×/1×/2× playback speed.",
        ],
        "05_Dual_3D_Twin.png",
    ),
    (
        "09 · Maintenance Decision Simulator",
        "OLS-Based Hypothetical What-If Analysis",
        [
            "No forced positive slope — faithfully handles stable, decreasing, noisy & accelerating tracks.",
            "Models inspection frequency detection delay & resource load without altering defect growth.",
            "OLS prediction intervals (where n >= 4) & explicit threshold-crossing at h=0 handling.",
        ],
        "07_Decision_Simulator.png",
    ),
    (
        "10 · Seven-Agent Evidence Review",
        "Deterministic Hub-and-Spoke Reconciliation",
        [
            "7 bounded read-only agents run deterministic_local rule-based synthesis (0 paid APIs).",
            "Reconciles cross-module tensions with exact DB evidence citations (AGT-7EB06CAA).",
            "Mandatory human approval gate blocks autonomous railway actions.",
        ],
        "08_AI_Agents.png",
    ),
    (
        "11 · Innovation & Practical Potential",
        "Verified Competition-Ready Engineering",
        [
            "42/42 backend & ML pytest · 6/6 frontend Vitest · strict mypy (47 files) · zero ESLint warnings.",
            "Strict Playwright checks across 8 viewports (1920 down to 360 px) with zero console errors.",
            "12-step live Judge Mode with 3-Min / 7-Min pacing and exact PDF identifier validation.",
        ],
        "10_Mobile_390.png",
    ),
    (
        "12 · Conclusion & Future Validation",
        "Honest Roadmap to Authorized Railway Data",
        [
            "Current state: verified synthetic research prototype — no RDSO certification claimed.",
            "Next: onboard authorized USFD + GMT + axle-load logs under strict ABAC isolation.",
            "Calibrate physics-informed fatigue models with qualified metallurgical review.",
        ],
        None,
    ),
]


def build_deck() -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    for idx, (kicker, title, bullets, img_name) in enumerate(SLIDES, start=1):
        slide = prs.slides.add_slide(blank)
        bg = slide.background.fill
        bg.solid()
        bg.fore_color.rgb = BG

        # Accent bar
        bar = slide.shapes.add_shape(1, Inches(0), Inches(0), Inches(13.333), Inches(0.12))
        bar.fill.solid()
        bar.fill.fore_color.rgb = PRIMARY
        bar.line.fill.background()

        # Kicker
        tb_k = slide.shapes.add_textbox(Inches(0.65), Inches(0.45), Inches(11.5), Inches(0.35))
        p_k = tb_k.text_frame.paragraphs[0]
        p_k.text = kicker.upper()
        p_k.font.size = Pt(12)
        p_k.font.bold = True
        p_k.font.color.rgb = PRIMARY

        # Title
        tb_t = slide.shapes.add_textbox(Inches(0.65), Inches(0.82), Inches(12.0), Inches(0.75))
        p_t = tb_t.text_frame.paragraphs[0]
        p_t.text = title
        p_t.font.size = Pt(28)
        p_t.font.bold = True
        p_t.font.color.rgb = INK

        # Text card
        has_img = bool(img_name and os.path.exists(os.path.join(ROOT, img_name)))
        card_w = Inches(5.35) if has_img else Inches(11.9)
        card = slide.shapes.add_shape(5, Inches(0.65), Inches(1.85), card_w, Inches(4.65))
        card.fill.solid()
        card.fill.fore_color.rgb = WHITE
        card.line.color.rgb = BORDER
        card.line.width = Pt(1.25)

        tf = slide.shapes.add_textbox(
            Inches(0.95), Inches(2.15), card_w - Inches(0.6), Inches(4.1)
        ).text_frame
        tf.word_wrap = True
        for bi, btxt in enumerate(bullets):
            p = tf.paragraphs[0] if bi == 0 else tf.add_paragraph()
            p.text = f"•  {btxt}"
            p.font.size = Pt(16 if has_img else 20)
            p.font.color.rgb = INK
            p.space_after = Pt(18)

        if has_img and img_name:
            img_path = os.path.join(ROOT, img_name)
            slide.shapes.add_picture(
                img_path, Inches(6.35), Inches(1.85), width=Inches(6.35)
            )

        # Footer
        tb_f = slide.shapes.add_textbox(Inches(0.65), Inches(6.88), Inches(12.0), Inches(0.35))
        p_f = tb_f.text_frame.paragraphs[0]
        p_f.text = (
            f"RailGuard AI · PS 07 · Synthetic Research Prototype (Advisory Only)   |   "
            f"Slide {idx} / {len(SLIDES)}"
        )
        p_f.font.size = Pt(10)
        p_f.font.color.rgb = MUTED

    prs.save(OUT_PATH)
    print(f"SAVED_PPTX={OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes)")


if __name__ == "__main__":
    build_deck()
