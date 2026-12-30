"""Phase 13 Centralized Reporting — Publication-Grade Unicode PDF, CSV/JSON & Human Review API."""

import csv
import io
import json
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fpdf import FPDF
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import Permission, Role
from app.core.security import utc_now
from app.models.agents import AgentStepLog, AgentWorkflowRun
from app.models.comparisons import ComparisonRun
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    HumanReviewRecord,
    InspectionRun,
    ModelVersion,
    ResearchSpecimen,
)
from app.models.security import User
from app.models.trends import TrendAnalysisRun
from app.services.audit import append_audit_event
from app.services.synthetic_generator import sanitize_csv_cell

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])

ReadRepDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
ReviewRepDep = Annotated[User, Depends(require_permission(Permission.REVIEW_WRITE))]


class ReviewDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    review_status: Literal["UNDER_REVIEW", "ACKNOWLEDGED", "DISMISSED_ARTIFACT"]
    rationale: str = Field(min_length=5, max_length=500)


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _find_unicode_fonts() -> tuple[str | None, str | None]:
    """Locate a cross-platform Unicode TTF font pair (regular, bold)."""
    candidates = [
        (Path(r"C:\Windows\Fonts\segoeui.ttf"), Path(r"C:\Windows\Fonts\segoeuib.ttf")),
        (Path(r"C:\Windows\Fonts\arial.ttf"), Path(r"C:\Windows\Fonts\arialbd.ttf")),
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
        ),
    ]
    for reg, bold in candidates:
        if reg.exists() and bold.exists():
            return str(reg), str(bold)
    return None, None


def _ascii_fallback(val: Any) -> str:
    """Clean transliteration fallback only when no Unicode TTF font exists."""
    s = str(val)
    replacements = {
        "\u2014": "-",
        "\u2013": "-",
        "\u00b7": "|",
        "\u00b1": "+/-",
        "\u00b2": "^2",
        "\u03bc": "mean",
        "\u03c3": "std",
        "\u03b1": "alpha",
        "\u2192": "->",
        "\u00d7": "x",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2026": "...",
    }
    for src, dst in replacements.items():
        s = s.replace(src, dst)
    return s.encode("latin-1", "replace").decode("latin-1")


class _RailGuardPDF(FPDF):
    """Branded light-theme research report PDF with real page numbers."""

    def __init__(self, report_id: str, report_title: str) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.report_id = report_id
        self.report_title = report_title
        self.has_unicode = False
        reg, bold = _find_unicode_fonts()
        if reg and bold:
            self.add_font("RGFont", "", reg)
            self.add_font("RGFont", "B", bold)
            self.add_font("RGFont", "I", reg)
            self.font_family_name = "RGFont"
            self.has_unicode = True
        else:
            self.font_family_name = "Helvetica"
        self.alias_nb_pages()
        self.set_auto_page_break(auto=True, margin=18)

    def txt(self, val: Any) -> str:
        return str(val) if self.has_unicode else _ascii_fallback(val)

    def header(self) -> None:
        if self.page_no() == 1:
            return
        self.set_fill_color(244, 248, 255)
        self.rect(0, 0, 210, 14, style="F")
        self.set_draw_color(191, 219, 254)
        self.line(0, 14, 210, 14)
        self.set_xy(14, 4.5)
        self.set_font(self.font_family_name, "B", 8)
        self.set_text_color(37, 99, 235)
        clean_title = self.report_title.replace("RailGuard AI — ", "")
        self.cell(110, 5, self.txt(f"RailGuard AI  ·  {clean_title}"))
        self.set_font(self.font_family_name, "", 8)
        self.set_text_color(100, 116, 139)
        self.cell(0, 5, self.txt(f"Report ID: {self.report_id}"), align="R")
        self.set_y(20)

    def footer(self) -> None:
        self.set_y(-13)
        self.set_draw_color(226, 232, 240)
        self.line(14, 283, 196, 283)
        self.set_font(self.font_family_name, "", 7.5)
        self.set_text_color(100, 116, 139)
        self.cell(
            135,
            6,
            self.txt(
                "RailGuard AI (PS 07)  ·  Synthetic Research Data Only  ·  "
                "Advisory — Human Review Required"
            ),
        )
        self.cell(0, 6, self.txt(f"Page {self.page_no()} of {{nb}}"), align="R")

    def section_heading(self, title: str) -> None:
        if self.get_y() > 248:
            self.add_page()
        self.ln(4)
        y = self.get_y()
        self.set_fill_color(37, 99, 235)
        self.rect(14, y + 0.8, 2.2, 5.2, style="F")
        self.set_xy(19, y)
        self.set_font(self.font_family_name, "B", 11)
        self.set_text_color(30, 41, 59)
        self.cell(0, 6.8, self.txt(title), new_x="LMARGIN", new_y="NEXT")
        self.ln(1.8)

    def draw_table(
        self,
        headers: list[str],
        rows: list[list[str]],
        col_widths: list[float],
        alignments: list[str] | None = None,
    ) -> None:
        self.set_x(14)
        self.set_fill_color(224, 242, 254)
        self.set_text_color(30, 58, 138)
        self.set_draw_color(191, 219, 254)
        self.set_font(self.font_family_name, "B", 8)
        aligns = alignments or ["L"] * len(headers)
        for h, w, al in zip(headers, col_widths, aligns, strict=True):
            self.cell(w, 7, self.txt(h), border=1, align=al, fill=True)
        self.ln()

        self.set_font(self.font_family_name, "", 8)
        for r_idx, row in enumerate(rows):
            if self.get_y() > 262:
                self.add_page()
                self.set_x(14)
                self.set_fill_color(224, 242, 254)
                self.set_text_color(30, 58, 138)
                self.set_font(self.font_family_name, "B", 8)
                for h, w, al in zip(headers, col_widths, aligns, strict=True):
                    self.cell(w, 7, self.txt(h), border=1, align=al, fill=True)
                self.ln()
                self.set_font(self.font_family_name, "", 8)
            fill = r_idx % 2 == 1
            self.set_fill_color(248, 250, 252) if fill else self.set_fill_color(255, 255, 255)
            self.set_text_color(30, 41, 59)
            self.set_draw_color(226, 232, 240)
            self.set_x(14)
            for cell_val, w, al in zip(row, col_widths, aligns, strict=True):
                self.cell(w, 6.2, self.txt(cell_val), border=1, align=al, fill=fill)
            self.ln()
        self.ln(2)

    def draw_kpi_strip(self, kpis: list[tuple[str, str, tuple[int, int, int]]]) -> None:
        gap = 3.5
        w = (182 - gap * (len(kpis) - 1)) / len(kpis)
        y = self.get_y()
        for idx, (label, value, rgb) in enumerate(kpis):
            x = 14 + idx * (w + gap)
            self.set_fill_color(*rgb)
            self.set_draw_color(191, 219, 254)
            self.rect(x, y, w, 17, style="DF")
            self.set_xy(x + 3, y + 2.5)
            self.set_font(self.font_family_name, "B", 6.8)
            self.set_text_color(71, 85, 105)
            self.cell(w - 6, 4, self.txt(label.upper()))
            self.set_xy(x + 3, y + 7.5)
            self.set_font(self.font_family_name, "B", 11)
            self.set_text_color(30, 41, 59)
            self.cell(w - 6, 6.5, self.txt(value))
        self.set_y(y + 21)

    def draw_grouped_bar_chart(
        self,
        title: str,
        labels: list[str],
        series_a: list[float],
        series_b: list[float],
        name_a: str,
        name_b: str,
        err_a: list[float] | None = None,
        err_b: list[float] | None = None,
    ) -> None:
        if not labels:
            return
        chart_h = 56.0
        if self.get_y() + chart_h + 18 > 272:
            self.add_page()
        x0, y0, cw = 26.0, self.get_y() + 10.0, 166.0
        ch = 38.0
        # Card background
        self.set_fill_color(250, 252, 255)
        self.set_draw_color(191, 219, 254)
        self.rect(14, self.get_y(), 182, chart_h, style="DF")

        self.set_xy(18, self.get_y() + 2.5)
        self.set_font(self.font_family_name, "B", 8.5)
        self.set_text_color(30, 41, 59)
        self.cell(100, 5, self.txt(title))

        # Legend
        self.set_fill_color(96, 165, 250)
        self.rect(128, self.get_y() + 1.2, 3, 2.8, style="F")
        self.set_xy(132, self.get_y())
        self.set_font(self.font_family_name, "", 7.2)
        self.set_text_color(71, 85, 105)
        self.cell(28, 5, self.txt(name_a))
        self.set_fill_color(139, 92, 246)
        self.rect(162, self.get_y() + 1.2, 3, 2.8, style="F")
        self.set_xy(166, self.get_y())
        self.cell(28, 5, self.txt(name_b))

        max_val = max(
            [v + (err_a[i] if err_a else 0.0) for i, v in enumerate(series_a)]
            + [v + (err_b[i] if err_b else 0.0) for i, v in enumerate(series_b)]
            + [1.0]
        )
        max_axis = max_val * 1.15

        # Gridlines & Y ticks
        self.set_draw_color(226, 232, 240)
        self.set_font(self.font_family_name, "", 6.8)
        self.set_text_color(100, 116, 139)
        for step in range(5):
            frac = step / 4.0
            gy = y0 + ch - frac * ch
            self.line(x0, gy, x0 + cw, gy)
            self.set_xy(15, gy - 2)
            self.cell(9.5, 4, f"{max_axis * frac:.1f}", align="R")

        # Bars
        slot = cw / len(labels)
        bar_w = min(14.0, slot * 0.28)
        for i, lbl in enumerate(labels):
            cx = x0 + slot * i + slot / 2.0
            va, vb = series_a[i], series_b[i]
            ha = max(0.5, (va / max_axis) * ch)
            hb = max(0.5, (vb / max_axis) * ch)

            self.set_fill_color(96, 165, 250)
            self.rect(cx - bar_w - 0.8, y0 + ch - ha, bar_w, ha, style="F")
            self.set_fill_color(139, 92, 246)
            self.rect(cx + 0.8, y0 + ch - hb, bar_w, hb, style="F")

            if err_a and err_a[i] > 0:
                ea = (err_a[i] / max_axis) * ch
                ex = cx - bar_w / 2 - 0.8
                self.set_draw_color(30, 64, 175)
                self.line(ex, y0 + ch - ha - ea, ex, min(y0 + ch, y0 + ch - ha + ea))
            if err_b and err_b[i] > 0:
                eb = (err_b[i] / max_axis) * ch
                ex = cx + bar_w / 2 + 0.8
                self.set_draw_color(91, 33, 182)
                self.line(ex, y0 + ch - hb - eb, ex, min(y0 + ch, y0 + ch - hb + eb))

            self.set_xy(cx - slot / 2, y0 + ch + 1.2)
            self.set_font(self.font_family_name, "", 6.8)
            self.set_text_color(51, 65, 85)
            self.cell(slot, 4, self.txt(lbl), align="C")

        self.set_y(y0 - 10 + chart_h + 3)

    def draw_line_chart(
        self,
        title: str,
        labels: list[str],
        avg_vals: list[float],
        max_vals: list[float],
    ) -> None:
        if len(labels) < 2:
            return
        chart_h = 52.0
        if self.get_y() + chart_h + 14 > 272:
            self.add_page()
        y_card = self.get_y()
        x0, y0, cw, ch = 26.0, y_card + 10.0, 166.0, 34.0
        self.set_fill_color(250, 252, 255)
        self.set_draw_color(191, 219, 254)
        self.rect(14, y_card, 182, chart_h, style="DF")

        self.set_xy(18, y_card + 2.5)
        self.set_font(self.font_family_name, "B", 8.5)
        self.set_text_color(30, 41, 59)
        self.cell(100, 5, self.txt(title))

        # Legend
        self.set_draw_color(37, 99, 235)
        self.set_line_width(0.7)
        self.line(128, y_card + 5, 134, y_card + 5)
        self.set_xy(135, y_card + 2.5)
        self.set_font(self.font_family_name, "", 7.0)
        self.set_text_color(71, 85, 105)
        self.cell(24, 5, self.txt("Mean Size"))
        self.set_draw_color(139, 92, 246)
        self.line(160, y_card + 5, 166, y_card + 5)
        self.set_xy(167, y_card + 2.5)
        self.cell(24, 5, self.txt("Peak Size"))
        self.set_line_width(0.2)

        top = max(max_vals + avg_vals + [10.0]) * 1.12
        self.set_draw_color(226, 232, 240)
        self.set_font(self.font_family_name, "", 6.8)
        self.set_text_color(100, 116, 139)
        for step in range(4):
            frac = step / 3.0
            gy = y0 + ch - frac * ch
            self.line(x0, gy, x0 + cw, gy)
            self.set_xy(15, gy - 2)
            self.cell(9.5, 4, f"{top * frac:.0f}", align="R")

        def _pt(i: int, val: float) -> tuple[float, float]:
            px = x0 + (i / max(1, len(labels) - 1)) * cw
            py = y0 + ch - (val / top) * ch
            return px, py

        for vals, rgb in [(avg_vals, (37, 99, 235)), (max_vals, (139, 92, 246))]:
            self.set_draw_color(*rgb)
            self.set_line_width(0.75)
            for i in range(len(vals) - 1):
                p1, p2 = _pt(i, vals[i]), _pt(i + 1, vals[i + 1])
                self.line(p1[0], p1[1], p2[0], p2[1])
            self.set_fill_color(*rgb)
            for i, v in enumerate(vals):
                px, py = _pt(i, v)
                self.ellipse(px - 1.1, py - 1.1, 2.2, 2.2, style="F")
        self.set_line_width(0.2)

        self.set_font(self.font_family_name, "", 6.8)
        self.set_text_color(51, 65, 85)
        for i, lbl in enumerate(labels):
            px, _ = _pt(i, 0)
            self.set_xy(px - 9, y0 + ch + 1.2)
            self.cell(18, 4, self.txt(lbl), align="C")

        self.set_y(y_card + chart_h + 3)


def _fetch_growth_series(
    db: DbDep, batch_id: str | None
) -> tuple[list[str], list[float], list[float]]:
    if not batch_id:
        return [], [], []
    stmt = (
        select(
            InspectionRun.run_sequence,
            func.avg(DefectObservation.size_index),
            func.max(DefectObservation.size_index),
        )
        .join(DefectObservation, DefectObservation.inspection_run_id == InspectionRun.id)
        .where(
            InspectionRun.dataset_batch_id == batch_id,
            DefectObservation.size_index.is_not(None),
            DefectObservation.is_duplicate_flag.is_(False),
        )
        .group_by(InspectionRun.run_sequence)
        .order_by(InspectionRun.run_sequence.asc())
    )
    labels: list[str] = []
    avgs: list[float] = []
    maxs: list[float] = []
    for seq, avg_v, max_v in db.execute(stmt).all():
        labels.append(f"Run {int(seq) if isinstance(seq, int | float) else 0}")
        avgs.append(round(float(avg_v) if isinstance(avg_v, int | float) else 0.0, 2))
        maxs.append(round(float(max_v) if isinstance(max_v, int | float) else 0.0, 2))
    return labels, avgs, maxs


def _fetch_latest_agent_summary(
    db: DbDep, batch_id: str | None
) -> tuple[str | None, list[list[str]]]:
    if not batch_id:
        return None, []
    wf = db.execute(
        select(AgentWorkflowRun)
        .where(AgentWorkflowRun.dataset_batch_id == batch_id)
        .order_by(AgentWorkflowRun.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    if wf is None:
        return None, []
    steps = (
        db.execute(
            select(AgentStepLog)
            .where(AgentStepLog.workflow_run_id == wf.id)
            .order_by(AgentStepLog.step_order.asc())
        )
        .scalars()
        .all()
    )
    rows = [
        [
            f"{s.step_order}. {s.agent_name.replace(' Agent', '')}",
            s.status,
            s.output_summary[:64] + ("…" if len(s.output_summary) > 64 else ""),
        ]
        for s in steps
    ]
    return f"{wf.workflow_code} ({wf.approval_status})", rows


def _render_professional_pdf(
    *,
    title: str,
    code: str,
    exec_summary: str,
    kpis: list[tuple[str, str, tuple[int, int, int]]],
    meta_rows: list[list[str]],
    data_table: tuple[str, list[str], list[list[str]], list[float], list[str]] | None,
    bar_chart: dict[str, Any] | None,
    line_chart: tuple[list[str], list[float], list[float]] | None,
    uncertainty_note: str,
    agent_info: tuple[str | None, list[list[str]]],
    human_review_status: str,
) -> bytes:
    pdf = _RailGuardPDF(report_id=code, report_title=title)
    pdf.add_page()

    # Hero Branded Banner
    pdf.set_fill_color(244, 248, 255)
    pdf.rect(0, 0, 210, 38, style="F")
    pdf.set_fill_color(37, 99, 235)
    pdf.rect(0, 0, 210, 2.5, style="F")

    # Vector Shield Logo Emblem
    pdf.set_fill_color(224, 242, 254)
    pdf.set_draw_color(37, 99, 235)
    pdf.rect(14, 10, 12, 14, style="DF")
    pdf.set_xy(14, 13.5)
    pdf.set_font(pdf.font_family_name, "B", 10)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(12, 7, "RG", align="C")

    pdf.set_xy(30, 9.5)
    pdf.set_font(pdf.font_family_name, "B", 16)
    pdf.set_text_color(30, 41, 59)
    pdf.cell(0, 8, pdf.txt(title))

    pdf.set_xy(30, 18)
    pdf.set_font(pdf.font_family_name, "", 9)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(
        0,
        5,
        pdf.txt(
            f"Report ID: {code}  ·  Generated: {utc_now().strftime('%Y-%m-%d %H:%M UTC')}  ·  "
            "PS 07 Research Platform"
        ),
    )

    pdf.set_xy(14, 28)
    pdf.set_fill_color(237, 233, 254)
    pdf.set_draw_color(196, 181, 253)
    pdf.set_text_color(76, 29, 149)
    pdf.set_font(pdf.font_family_name, "B", 7.8)
    pdf.cell(
        182,
        6.5,
        pdf.txt(
            "SYNTHETIC RESEARCH DATA ONLY  ·  ADVISORY PROTOTYPE  ·  "
            "NOT CERTIFIED BY INDIAN RAILWAYS OR RDSO"
        ),
        border=1,
        align="C",
        fill=True,
    )

    pdf.set_y(42)

    # Executive Summary
    pdf.section_heading("Executive Summary")
    pdf.set_x(14)
    pdf.set_font(pdf.font_family_name, "", 9)
    pdf.set_text_color(51, 65, 85)
    pdf.multi_cell(182, 5.2, pdf.txt(exec_summary))
    pdf.ln(3)

    # KPI Strip
    pdf.draw_kpi_strip(kpis)

    # Metadata Structured Table
    pdf.section_heading("Provenance & Specimen Metadata")
    pdf.draw_table(
        ["Attribute", "Value", "Attribute", "Value"],
        meta_rows,
        [36, 55, 36, 55],
        ["L", "L", "L", "L"],
    )

    # Optional Bar Chart (e.g., Model Comparison with Error Bars)
    if bar_chart:
        pdf.section_heading(bar_chart["section"])
        pdf.draw_grouped_bar_chart(
            title=bar_chart["title"],
            labels=bar_chart["labels"],
            series_a=bar_chart["series_a"],
            series_b=bar_chart["series_b"],
            name_a=bar_chart["name_a"],
            name_b=bar_chart["name_b"],
            err_a=bar_chart.get("err_a"),
            err_b=bar_chart.get("err_b"),
        )

    # Structured Results Table
    if data_table:
        sec_title, headers, rows, widths, aligns = data_table
        pdf.section_heading(sec_title)
        pdf.draw_table(headers, rows, widths, aligns)

    # Historical Defect Growth Chart
    if line_chart and len(line_chart[0]) >= 2:
        pdf.section_heading("Historical Synthetic Defect Growth Trajectory")
        pdf.draw_line_chart(
            "Mean & Peak Synthetic Size Index (Dimensionless, Duplicates Excluded)",
            line_chart[0],
            line_chart[1],
            line_chart[2],
        )

    # Uncertainty Explanation
    pdf.section_heading("Uncertainty & Validation Protocol")
    pdf.set_fill_color(240, 249, 255)
    pdf.set_draw_color(186, 230, 253)
    pdf.set_text_color(30, 58, 138)
    pdf.set_font(pdf.font_family_name, "", 8.5)
    pdf.set_x(14)
    pdf.multi_cell(182, 5.0, pdf.txt(uncertainty_note), border=1, fill=True)

    # Agent Findings (if available)
    wf_label, agent_rows = agent_info
    if agent_rows:
        pdf.section_heading(f"Deterministic Advisory Agent Findings ({wf_label})")
        pdf.draw_table(
            ["Agent", "Status", "Recorded Summary"],
            agent_rows,
            [44, 24, 114],
            ["L", "C", "L"],
        )

    # Human Review Status & Limitations
    pdf.section_heading("Human-Review Status & Research Limitations")
    pdf.set_fill_color(236, 253, 245)
    pdf.set_draw_color(167, 243, 208)
    pdf.set_text_color(6, 78, 59)
    pdf.set_font(pdf.font_family_name, "B", 8.5)
    pdf.set_x(14)
    pdf.cell(
        182, 6.5, pdf.txt(f"  Human-Review Status: {human_review_status}"), border=1, fill=True
    )
    pdf.ln(8)

    pdf.set_font(pdf.font_family_name, "", 8)
    pdf.set_text_color(71, 85, 105)
    limitations = [
        (
            "1. All observations use fictional, dimensionless demo indices — "
            "not calibrated railway measurements."
        ),
        (
            "2. No Indian Railways or RDSO engineering approval or operational "
            "safety certification is claimed."
        ),
        (
            "3. ML outputs represent illustrative research projections, "
            "NOT certified remaining service life (RSL)."
        ),
        (
            "4. Deterministic local agents run without external LLMs or paid APIs; "
            "human engineering review is mandatory."
        ),
    ]
    for lim in limitations:
        pdf.set_x(14)
        pdf.multi_cell(182, 4.6, pdf.txt(lim))

    return bytes(pdf.output())


@router.get("/catalog")
def list_report_catalog(
    user: ReadRepDep,
    db: DbDep,
    report_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    batch_id: str | None = Query(default=None),
) -> dict[str, Any]:
    """Unified searchable catalog of provenance, comparison, trend, and ML reports."""
    allowed = _allowed_divisions(user)
    items: list[dict[str, Any]] = []

    for b in (
        db.execute(select(DatasetBatch).order_by(DatasetBatch.created_at.desc()).limit(20))
        .scalars()
        .all()
    ):
        b_divs = {d.strip().upper() for d in (b.division_scopes or [])}
        if allowed is not None and not (b_divs & allowed):
            continue
        items.append(
            {
                "id": b.id,
                "batch_id": b.id,
                "report_type": "provenance",
                "code": b.batch_code,
                "title": b.name,
                "division_scope": ",".join(b.division_scopes or ["ALL"]),
                "data_source_type": b.data_source_type,
                "validation_status": "UNVALIDATED_SYNTHETIC",
                "summary": (
                    f"{b.record_count} obs · seed={b.random_seed} · schema={b.schema_version}"
                ),
                "created_at": b.created_at.isoformat(),
            }
        )
    for c in (
        db.execute(select(ComparisonRun).order_by(ComparisonRun.created_at.desc()).limit(20))
        .scalars()
        .all()
    ):
        if allowed is not None and c.division_scope not in allowed:
            continue
        items.append(
            {
                "id": c.id,
                "batch_id": c.dataset_batch_id,
                "report_type": "comparison",
                "code": c.comparison_code,
                "title": f"Comparison ({c.algorithm})",
                "division_scope": c.division_scope,
                "data_source_type": c.data_source_type,
                "validation_status": "SYNTHETIC_EVALUATION_ONLY",
                "summary": (
                    f"matched={c.summary_json.get('matched_count', 0)} · "
                    f"ambig={c.summary_json.get('ambiguous_count', 0)}"
                ),
                "created_at": c.created_at.isoformat(),
            }
        )
    for t in (
        db.execute(select(TrendAnalysisRun).order_by(TrendAnalysisRun.created_at.desc()).limit(20))
        .scalars()
        .all()
    ):
        if allowed is not None and t.division_scope not in allowed:
            continue
        items.append(
            {
                "id": t.id,
                "batch_id": t.dataset_batch_id,
                "report_type": "trend",
                "code": t.analysis_code,
                "title": f"Trend Analysis ({t.grouping_mode})",
                "division_scope": t.division_scope,
                "data_source_type": t.data_source_type,
                "validation_status": "SYNTHETIC_STATISTICAL_DEMO",
                "summary": (
                    f"tracks={t.summary_json.get('total_tracks', 0)} · "
                    f"changes={t.summary_json.get('total_change_events', 0)}"
                ),
                "created_at": t.created_at.isoformat(),
            }
        )
    for m in (
        db.execute(select(ModelVersion).order_by(ModelVersion.created_at.desc()).limit(20))
        .scalars()
        .all()
    ):
        mj = m.metrics_json or {}
        m_scope = str(mj.get("division_scope", "ALL")).upper()
        if allowed is not None and m_scope not in allowed:
            continue
        items.append(
            {
                "id": m.id,
                "batch_id": m.training_batch_id,
                "report_type": "model",
                "code": m.model_code,
                "title": f"ML Forecast ({m.algorithm_name})",
                "division_scope": str(mj.get("division_scope", "ALL")),
                "data_source_type": m.data_source_type,
                "validation_status": "FIELD_VALIDATED"
                if m.validated_for_field_use
                else "UNVALIDATED_SYNTHETIC",
                "summary": (
                    f"status={mj.get('status')} · seed={mj.get('random_seed')} · "
                    f"pairs={mj.get('total_step_pairs')}"
                ),
                "created_at": m.created_at.isoformat(),
            }
        )

    items.sort(key=lambda r: r["created_at"], reverse=True)
    if batch_id and batch_id != "ALL":
        items = [i for i in items if i.get("batch_id") == batch_id]
    if report_type and report_type != "ALL":
        items = [i for i in items if i["report_type"] == report_type]
    if search:
        q = search.strip().lower()
        items = [
            i
            for i in items
            if q in i["code"].lower() or q in i["title"].lower() or q in i["summary"].lower()
        ]
    return {"items": items, "total": len(items), "disclaimer": SYNTHETIC_DISCLAIMER}


@router.get("/export/{report_type}/{item_id}")
def export_central_report(
    report_type: Literal["provenance", "comparison", "trend", "model"],
    item_id: str,
    user: ReadRepDep,
    db: DbDep,
    request: Request,
    fmt: Literal["pdf", "csv", "json"] = Query(default="pdf", alias="format"),
) -> Response:
    """Download a branded Unicode PDF with vector charts, CSV, or structured JSON report."""
    allowed = _allowed_divisions(user)
    title = f"RailGuard AI — {report_type.title()} Research Report"
    code = item_id[:8]
    rows: list[tuple[str, str]] = []
    exec_summary = ""
    kpis: list[tuple[str, str, tuple[int, int, int]]] = []
    meta_rows: list[list[str]] = []
    data_table: tuple[str, list[str], list[list[str]], list[float], list[str]] | None = None
    bar_chart: dict[str, Any] | None = None
    line_chart: tuple[list[str], list[float], list[float]] | None = None
    uncertainty_note = (
        "All values are derived from synthetic, dimensionless research fixtures. "
        "No field validation or calibrated remaining service life (RSL) is claimed."
    )
    human_review_status = "PENDING HUMAN REVIEW (Advisory Demo Only)"
    batch_id_for_context: str | None = None

    if report_type == "provenance":
        obj = db.execute(
            select(DatasetBatch).where(DatasetBatch.id == item_id)
        ).scalar_one_or_none()
        if obj is None:
            raise HTTPException(status_code=404, detail="Report source not found.")
        b_divs = {d.strip().upper() for d in (obj.division_scopes or [])}
        if allowed is not None and not (b_divs & allowed):
            raise HTTPException(status_code=403, detail="Access denied for division scope.")
        code = obj.batch_code
        batch_id_for_context = obj.id
        qs = obj.quality_summary_json or {}
        exec_summary = (
            f"This provenance report documents synthetic USFD dataset batch {obj.batch_code} "
            f"({obj.name}), containing {obj.record_count} observations generated with random seed "
            f"{obj.random_seed}. Data completeness is {qs.get('completeness_pct', 0)}% with "
            "missing and duplicate records explicitly flagged rather than silently imputed."
        )
        kpis = [
            ("Total Records", str(obj.record_count), (224, 242, 254)),
            ("Completeness", f"{qs.get('completeness_pct', 0)}%", (220, 252, 231)),
            ("Missing Size", str(qs.get("missing_size_count", 0)), (237, 233, 254)),
            ("Duplicates", str(qs.get("duplicate_candidate_count", 0)), (254, 243, 199)),
        ]
        meta_rows = [
            ["Batch Code", obj.batch_code, "Source Type", obj.data_source_type],
            ["Schema Version", obj.schema_version, "Generator", f"v{obj.generator_version}"],
            [
                "Random Seed",
                str(obj.random_seed),
                "Divisions",
                ", ".join(obj.division_scopes or []),
            ],
            ["Units", "Dimensionless demo idx", "Validation", "UNVALIDATED SYNTHETIC"],
        ]
        data_table = (
            "Data Quality Breakdown",
            ["Quality Metric", "Count", "Handling Policy"],
            [
                [
                    "Complete Observations",
                    str(qs.get("complete_observations", 0)),
                    "Included in analytics",
                ],
                [
                    "Missing Size Index",
                    str(qs.get("missing_size_count", 0)),
                    "Preserved as NULL (excluded from ML)",
                ],
                [
                    "Missing Amplitude",
                    str(qs.get("missing_amplitude_count", 0)),
                    "Preserved as NULL",
                ],
                [
                    "Duplicate Candidates",
                    str(qs.get("duplicate_candidate_count", 0)),
                    "Flagged & excluded from ML",
                ],
                [
                    "Zone Inconsistencies",
                    str(qs.get("simulated_zone_inconsistencies", 0)),
                    "Logged in SHA-256 snapshot",
                ],
            ],
            [56, 26, 100],
            ["L", "R", "L"],
        )
        line_chart = _fetch_growth_series(db, obj.id)
        rows = [
            ("Batch Code", obj.batch_code),
            ("Name", obj.name),
            ("Completeness %", str(qs.get("completeness_pct", 0))),
            ("Record Count", str(obj.record_count)),
            ("Random Seed", str(obj.random_seed)),
            ("Divisions", ", ".join(obj.division_scopes or [])),
            ("Validation Status", "UNVALIDATED SYNTHETIC DEMO"),
        ]

    elif report_type == "comparison":
        obj_c = db.execute(
            select(ComparisonRun).where(ComparisonRun.id == item_id)
        ).scalar_one_or_none()
        if obj_c is None:
            raise HTTPException(status_code=404, detail="Report source not found.")
        if allowed is not None and obj_c.division_scope not in allowed:
            raise HTTPException(status_code=403, detail="Access denied for division scope.")
        code = obj_c.comparison_code
        batch_id_for_context = obj_c.dataset_batch_id
        cs = obj_c.summary_json or {}
        ev = obj_c.evaluation_json or {}
        exec_summary = (
            f"Successive inspection comparison {obj_c.comparison_code} executed using the "
            f"{obj_c.algorithm} linkage engine within division {obj_c.division_scope}. "
            f"Matched {cs.get('matched_count', 0)} pairs with {cs.get('ambiguous_count', 0)} "
            "ambiguous item(s) routed for human engineering adjudication."
        )
        kpis = [
            ("Matched Pairs", str(cs.get("matched_count", 0)), (220, 252, 231)),
            ("Ambiguous", str(cs.get("ambiguous_count", 0)), (254, 243, 199)),
            (
                "New / Missing",
                f"{cs.get('new_count', 0)} / {cs.get('missing_count', 0)}",
                (224, 242, 254),
            ),
            ("Synth. F1", f"{ev.get('f1_score', '—')}", (237, 233, 254)),
        ]
        meta_rows = [
            ["Comparison Code", obj_c.comparison_code, "Algorithm", obj_c.algorithm],
            ["Division Scope", obj_c.division_scope, "Tolerance", str(obj_c.chainage_tolerance)],
            ["Source Type", obj_c.data_source_type, "Validation", "SYNTHETIC EVAL ONLY"],
            ["Precision", str(ev.get("precision", "—")), "Recall", str(ev.get("recall", "—"))],
        ]
        data_table = (
            "Matching Summary",
            ["Category", "Count", "Review Action"],
            [
                [
                    "Matched Pairs",
                    str(cs.get("matched_count", 0)),
                    "Accepted for longitudinal tracking",
                ],
                [
                    "Ambiguous Candidates",
                    str(cs.get("ambiguous_count", 0)),
                    "Requires human adjudication",
                ],
                ["New Observations", str(cs.get("new_count", 0)), "Monitor in subsequent run"],
                [
                    "Missing Observations",
                    str(cs.get("missing_count", 0)),
                    "Verify data completeness",
                ],
            ],
            [56, 26, 100],
            ["L", "R", "L"],
        )
        line_chart = _fetch_growth_series(db, obj_c.dataset_batch_id)
        rows = [
            ("Comparison Code", obj_c.comparison_code),
            ("Algorithm", obj_c.algorithm),
            ("Matched", str(cs.get("matched_count", 0))),
            ("Ambiguous", str(cs.get("ambiguous_count", 0))),
            ("Synthetic F1", str(ev.get("f1_score", "—"))),
            ("Validation Status", "SYNTHETIC EVALUATION ONLY"),
        ]

    elif report_type == "trend":
        obj_t = db.execute(
            select(TrendAnalysisRun).where(TrendAnalysisRun.id == item_id)
        ).scalar_one_or_none()
        if obj_t is None:
            raise HTTPException(status_code=404, detail="Report source not found.")
        if allowed is not None and obj_t.division_scope not in allowed:
            raise HTTPException(status_code=403, detail="Access denied for division scope.")
        code = obj_t.analysis_code
        batch_id_for_context = obj_t.dataset_batch_id
        ts = obj_t.summary_json or {}
        exec_summary = (
            f"Statistical trend analysis {obj_t.analysis_code} evaluated "
            f"{ts.get('total_tracks', 0)} virtual defect tracks using Theil-Sen slope, "
            f"Mann-Kendall significance (alpha={obj_t.significance_alpha}), and CUSUM "
            f"change-point detection. Detected {ts.get('accelerating_tracks', 0)} accelerating "
            f"track(s) and {ts.get('total_change_events', 0)} change event(s)."
        )
        kpis = [
            ("Total Tracks", str(ts.get("total_tracks", 0)), (224, 242, 254)),
            ("Accelerating", str(ts.get("accelerating_tracks", 0)), (254, 243, 199)),
            ("Steady Growth", str(ts.get("steady_growth_tracks", 0)), (220, 252, 231)),
            ("Change Events", str(ts.get("total_change_events", 0)), (237, 233, 254)),
        ]
        meta_rows = [
            ["Analysis Code", obj_t.analysis_code, "Grouping", obj_t.grouping_mode],
            ["Division Scope", obj_t.division_scope, "Noise Floor", str(obj_t.noise_floor)],
            [
                "Change Threshold",
                str(obj_t.change_threshold),
                "Alpha",
                str(obj_t.significance_alpha),
            ],
            ["Source Type", obj_t.data_source_type, "Validation", "SYNTHETIC DEMO ONLY"],
        ]
        data_table = (
            "Trend Classification Distribution",
            ["Regime Classification", "Tracks", "Interpretation"],
            [
                [
                    "Accelerating Growth",
                    str(ts.get("accelerating_tracks", 0)),
                    "Increasing slope — prioritize review",
                ],
                [
                    "Steady Growth",
                    str(ts.get("steady_growth_tracks", 0)),
                    "Consistent monotonic increase",
                ],
                [
                    "Noisy Growth",
                    str(ts.get("noisy_growth_tracks", 0)),
                    "High variance across cycles",
                ],
                [
                    "Stable / Plateau",
                    str(ts.get("stable_tracks", 0)),
                    "Minimal change within noise floor",
                ],
                [
                    "Insufficient Data",
                    str(ts.get("insufficient_data_tracks", 0)),
                    "Fewer than 3 clean points",
                ],
            ],
            [56, 26, 100],
            ["L", "R", "L"],
        )
        line_chart = _fetch_growth_series(db, obj_t.dataset_batch_id)
        rows = [
            ("Analysis Code", obj_t.analysis_code),
            ("Total Tracks", str(ts.get("total_tracks", 0))),
            ("Accelerating", str(ts.get("accelerating_tracks", 0))),
            ("Steady Growth", str(ts.get("steady_growth_tracks", 0))),
            ("Change Events", str(ts.get("total_change_events", 0))),
            ("Validation Status", "SYNTHETIC STATISTICAL DEMO"),
        ]

    else:
        obj_m = db.execute(
            select(ModelVersion).where(ModelVersion.id == item_id)
        ).scalar_one_or_none()
        if obj_m is None:
            raise HTTPException(status_code=404, detail="Report source not found.")
        mj = obj_m.metrics_json or {}
        m_scope = str(mj.get("division_scope", "ALL")).upper()
        if allowed is not None and m_scope not in allowed:
            raise HTTPException(status_code=403, detail="Access denied for division scope.")
        code = obj_m.model_code
        batch_id_for_context = obj_m.training_batch_id
        model_rows = mj.get("models", [])
        best_row = next(
            (r for r in model_rows if r.get("model_name") == obj_m.algorithm_name),
            model_rows[0] if model_rows else {},
        )
        repeats = int(mj.get("repeated_splits", 1) or 1)
        exec_summary = (
            f"ML forecasting evaluation {obj_m.model_code} benchmarked four algorithms across "
            f"{repeats}x repeated asset-grouped 60/20/20 splits ({mj.get('total_step_pairs', 0)} "
            f"step pairs, {mj.get('unique_tracks', 0)} virtual tracks). Selected strictly by "
            f"lowest validation RMSE mean: {obj_m.algorithm_name} "
            f"(test RMSE {best_row.get('test_rmse', '—')}, R² {best_row.get('test_r2', '—')})."
        )
        val_short = (
            obj_m.algorithm_name.replace("LINEAR_REGRESSION", "Linear Reg.")
            .replace("RANDOM_FOREST", "Random Forest")
            .replace("GRADIENT_BOOSTING", "Grad. Boost")
            .replace("NAIVE_PERSISTENCE", "Naive Baseline")
        )
        kpis = [
            ("Eval Protocol", f"{repeats}x Grouped", (224, 242, 254)),
            ("Val-Selected", val_short, (220, 252, 231)),
            ("Test RMSE", f"{best_row.get('test_rmse', '—')}", (237, 233, 254)),
            ("90% Coverage", f"{best_row.get('coverage_90_pct', '—')}%", (254, 243, 199)),
        ]
        meta_rows = [
            ["Model Code", obj_m.model_code, "Version Tag", obj_m.version_tag],
            [
                "Dataset Batch",
                str(mj.get("batch_code", "—")),
                "Random Seed",
                str(mj.get("random_seed", "—")),
            ],
            [
                "Pairs (Tr/Va/Te)",
                (
                    f"{mj.get('train_pairs', 0)} / {mj.get('val_pairs', 0)} / "
                    f"{mj.get('test_pairs', 0)}"
                ),
                "Horizon",
                f"+{mj.get('horizon_runs', 1)} cycle(s)",
            ],
            [
                "Selection Rule",
                "Validation RMSE only",
                "Test Match",
                "Yes" if mj.get("val_vs_test_winner_match", True) else "Diverged (no peeking)",
            ],
        ]
        short_names = [
            str(r.get("model_name", ""))
            .replace("NAIVE_PERSISTENCE", "Naive")
            .replace("LINEAR_REGRESSION", "Linear")
            .replace("RANDOM_FOREST", "Random Forest")
            .replace("GRADIENT_BOOSTING", "Grad. Boost")
            for r in model_rows
        ]
        bar_chart = {
            "section": "Model Performance Comparison (Validation vs Independent Test RMSE)",
            "title": f"RMSE Across {repeats}x Asset-Grouped Split(s) (Lower Is Better · ±std bars)",
            "labels": short_names,
            "series_a": [float(r.get("val_rmse", 0.0)) for r in model_rows],
            "series_b": [float(r.get("test_rmse", 0.0)) for r in model_rows],
            "err_a": [float(r.get("val_rmse_std", 0.0) or 0.0) for r in model_rows],
            "err_b": [float(r.get("test_rmse_std", 0.0) or 0.0) for r in model_rows],
            "name_a": "Validation RMSE",
            "name_b": "Test RMSE",
        }
        table_rows = [
            [
                str(r.get("model_name", "")),
                f"{float(r.get('val_rmse', 0)):.3f}"
                + (f" ± {float(r.get('val_rmse_std', 0)):.2f}" if r.get("val_rmse_std") else ""),
                f"{float(r.get('test_mae', 0)):.3f}",
                f"{float(r.get('test_rmse', 0)):.3f}"
                + (f" ± {float(r.get('test_rmse_std', 0)):.2f}" if r.get("test_rmse_std") else ""),
                f"{float(r.get('test_r2', 0)):.3f}",
                f"{float(r.get('coverage_90_pct', 0)):.1f}%",
                f"{float(r.get('vs_baseline_rmse_pct', 0)):+.1f}%",
            ]
            for r in model_rows
        ]
        data_table = (
            "Detailed Model Benchmark Table",
            [
                "Model",
                "Val RMSE (μ±σ)",
                "Test MAE",
                "Test RMSE (μ±σ)",
                "Test R²",
                "90% Cov.",
                "vs Base",
            ],
            table_rows,
            [38, 30, 18, 30, 20, 22, 24],
            ["L", "R", "R", "R", "R", "R", "R"],
        )
        line_chart = _fetch_growth_series(db, obj_m.training_batch_id)
        uncertainty_note = (
            f"Conformal-style empirical 90% residual quantiles calibrated on validation sets "
            f"(mean half-width ±{best_row.get('interval_half_width_90', '—')} dim. idx, "
            f"held-out coverage {best_row.get('coverage_90_pct', '—')}%). "
            f"{mj.get('xgboost_note', '')} Independent test splits are never used for "
            "model selection."
        )
        rows = [
            ("Model Code", obj_m.model_code),
            ("Best Validation Model", obj_m.algorithm_name),
            ("Repeated Splits", str(repeats)),
            ("Test RMSE", str(best_row.get("test_rmse", "—"))),
            ("Test R2", str(best_row.get("test_r2", "—"))),
            ("90% Coverage", f"{best_row.get('coverage_90_pct', '—')}%"),
            ("Field Validated", "False (Synthetic Demo Only)"),
        ]

    agent_info = _fetch_latest_agent_summary(db, batch_id_for_context)

    append_audit_event(
        db,
        action="reports.exported",
        resource_type=f"report_{report_type}",
        resource_id=item_id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={"code": code, "format": fmt},
        commit=True,
    )

    if fmt == "pdf":
        pdf_bytes = _render_professional_pdf(
            title=title,
            code=code,
            exec_summary=exec_summary,
            kpis=kpis,
            meta_rows=meta_rows,
            data_table=data_table,
            bar_chart=bar_chart,
            line_chart=line_chart,
            uncertainty_note=uncertainty_note,
            agent_info=agent_info,
            human_review_status=human_review_status,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{code}_{report_type}.pdf"'},
        )
    if fmt == "json":
        payload = {
            "title": title,
            "code": code,
            "disclaimer": SYNTHETIC_DISCLAIMER,
            "fields": dict(rows),
        }
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{code}_{report_type}.json"'},
        )

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([f"# {SYNTHETIC_DISCLAIMER}"])
    w.writerow(["field", "value"])
    for k, v in rows:
        w.writerow([sanitize_csv_cell(k), sanitize_csv_cell(v)])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{code}_{report_type}.csv"'},
    )


@router.get("/reviews")
def list_human_reviews(user: ReadRepDep, db: DbDep) -> list[dict[str, Any]]:
    """List centralized human review queue records (not engineering certification)."""
    allowed = _allowed_divisions(user)
    rows = (
        db.execute(
            select(HumanReviewRecord).order_by(HumanReviewRecord.reviewed_at.desc()).limit(50)
        )
        .scalars()
        .all()
    )
    specs = {s.id: s.specimen_code for s in db.execute(select(ResearchSpecimen)).scalars().all()}
    return [
        {
            "id": r.id,
            "specimen_id": r.specimen_id,
            "specimen_code": specs.get(r.specimen_id),
            "division_scope": r.division_scope,
            "review_status": r.review_status,
            "rationale": r.rationale,
            "reviewed_at": r.reviewed_at.isoformat(),
            "certification_note": "DEMO REVIEW ONLY — NOT ENGINEERING CERTIFICATION",
        }
        for r in rows
        if allowed is None or r.division_scope in allowed
    ]


@router.post("/reviews/{review_id}/decide")
def decide_human_review(
    review_id: str,
    payload: ReviewDecisionRequest,
    request: Request,
    user: ReviewRepDep,
    db: DbDep,
) -> dict[str, Any]:
    """Update demo human review status with rationale and audit log entry."""
    rec = db.execute(
        select(HumanReviewRecord).where(HumanReviewRecord.id == review_id)
    ).scalar_one_or_none()
    if rec is None:
        raise HTTPException(status_code=404, detail="Review record not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and rec.division_scope not in allowed:
        raise HTTPException(status_code=403, detail="Access denied for division scope.")

    rec.review_status = payload.review_status
    rec.rationale = payload.rationale.strip()
    rec.reviewer_user_id = user.id
    rec.reviewed_at = utc_now()
    db.flush()

    append_audit_event(
        db,
        action="reports.review_decided",
        resource_type="human_review_record",
        resource_id=rec.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={"review_status": rec.review_status},
        commit=True,
    )
    return {
        "id": rec.id,
        "review_status": rec.review_status,
        "rationale": rec.rationale,
        "reviewed_at": rec.reviewed_at.isoformat(),
        "certification_note": "DEMO REVIEW ONLY — NOT ENGINEERING CERTIFICATION",
    }
