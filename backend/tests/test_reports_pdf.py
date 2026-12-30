"""Regression tests for publication-grade PDF report generation (no raw JSON / encoding issues)."""

from fastapi.testclient import TestClient


def _admin_headers(client: TestClient) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "PDF QA User",
            "email": "pdfqa@railguard-demo.org",
            "password": "StrongPdfPass!2026#",
        },
    )
    assert reg.status_code in (200, 201, 409)
    # Upgrade happens via test fixture in conftest if needed; login with seeded admin if present
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "pdfqa@railguard-demo.org", "password": "StrongPdfPass!2026#"},
    )
    assert login.status_code == 200
    csrf = client.cookies.get("rg_csrf", "")
    return {"X-CSRF-Token": csrf} if csrf else {}


def test_pdf_generator_unicode_and_no_raw_json() -> None:
    from app.api.reports import _render_professional_pdf

    pdf_bytes = _render_professional_pdf(
        title="RailGuard AI — Model Research Report",
        code="MDL-TEST0001",
        exec_summary=(
            "Evaluated 4 models across 5× asset-grouped splits (Test RMSE 7.39 ± 1.37, R² 0.834)."
        ),
        kpis=[
            ("Eval Protocol", "5× Grouped", (224, 242, 254)),
            ("Val-Selected", "Linear Reg.", (220, 252, 231)),
            ("Test RMSE", "7.39", (237, 233, 254)),
            ("90% Coverage", "88.8%", (254, 243, 199)),
        ],
        meta_rows=[
            ["Model Code", "MDL-TEST0001", "Version", "0.11.0"],
            ["Selection Rule", "Validation RMSE only", "Validation", "Synthetic Only"],
        ],
        data_table=(
            "Detailed Model Benchmark Table",
            ["Model", "Val RMSE (μ±σ)", "Test RMSE (μ±σ)", "Test R²"],
            [
                ["NAIVE_PERSISTENCE", "8.656 ± 1.38", "8.730 ± 0.83", "0.787"],
                ["LINEAR_REGRESSION", "7.147 ± 1.00", "7.394 ± 1.37", "0.834"],
            ],
            [56, 42, 42, 42],
            ["L", "R", "R", "R"],
        ),
        bar_chart={
            "section": "Model Performance Comparison",
            "title": "RMSE Across 5× Splits",
            "labels": ["Naive", "Linear"],
            "series_a": [8.656, 7.147],
            "series_b": [8.730, 7.394],
            "err_a": [1.38, 1.0],
            "err_b": [0.83, 1.37],
            "name_a": "Val RMSE",
            "name_b": "Test RMSE",
        },
        line_chart=(
            ["Run 1", "Run 2", "Run 3"],
            [22.0, 31.5, 42.1],
            [34.0, 48.2, 65.0],
        ),
        uncertainty_note="Empirical 90% residual quantiles calibrated on validation sets.",
        agent_info=(
            "AGT-TEST01 (AWAITING_HUMAN_APPROVAL)",
            [["1. Data Validation", "WARNING", "Flagged 2 missing and 2 duplicate rows."]],
        ),
        human_review_status="PENDING HUMAN REVIEW (Advisory Demo Only)",
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_bytes[-1024:]
    assert len(pdf_bytes) > 4000
    assert b'{"model_name"' not in pdf_bytes
