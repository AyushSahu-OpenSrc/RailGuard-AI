"""Health, readiness, and platform metadata endpoints."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import get_db

router = APIRouter(tags=["system"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[Session, Depends(get_db)]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str


class ReadinessResponse(BaseModel):
    status: Literal["ready"]
    environment: str
    database_configured: bool


class MetaResponse(BaseModel):
    app_name: str
    version: str
    phase: str
    problem_statement: str
    data_source_mode: Literal["synthetic", "authorized"]
    advisory_only: bool
    autonomous_control_enabled: bool
    ai_provider: str


@router.get("/healthz", response_model=HealthResponse)
def healthz(settings: SettingsDep) -> HealthResponse:
    """Liveness probe for local checks and Render health monitoring."""
    return HealthResponse(
        status="ok",
        service="railguard-ai-api",
        version=settings.app_version,
    )


@router.get("/readyz", response_model=ReadinessResponse)
def readyz(settings: SettingsDep, db: DbDep) -> ReadinessResponse:
    """Readiness probe verifying active database connectivity."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unavailable.",
        ) from exc
    return ReadinessResponse(
        status="ready",
        environment=settings.app_env,
        database_configured=True,
    )


@router.get("/api/v1/meta", response_model=MetaResponse)
def platform_meta(settings: SettingsDep) -> MetaResponse:
    """Expose non-sensitive platform provenance and safety boundaries."""
    return MetaResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        phase="phase-04-data-schema-and-synthetic-generator",
        problem_statement="PS 07 - Defect Growth Propagation Analysis in Rails and Welds",
        data_source_mode=settings.data_source_mode,
        advisory_only=settings.advisory_only,
        autonomous_control_enabled=settings.autonomous_control_enabled,
        ai_provider=settings.ai_provider,
    )
