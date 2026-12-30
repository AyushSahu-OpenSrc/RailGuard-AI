"""Request and response schemas for Phase 03 authentication, RBAC/ABAC, and audit APIs."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.rbac import Permission, Role


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=1, max_length=128)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class MfaLoginVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mfa_challenge_token: str = Field(min_length=20, max_length=2048)
    code: str = Field(min_length=6, max_length=20)


class MfaConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=6, max_length=12)


class MfaDisableRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=128)
    code: str = Field(min_length=6, max_length=20)


class UserProfileResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: Role
    permissions: list[str]
    division_scopes: list[str]
    clearance_level: int
    is_active: bool
    mfa_enabled: bool
    recovery_codes_remaining: int
    created_at: datetime


class AuthSessionResponse(BaseModel):
    mfa_required: bool = False
    mfa_challenge_token: str | None = None
    csrf_token: str | None = None
    user: UserProfileResponse | None = None
    message: str


class MfaSetupResponse(BaseModel):
    secret: str
    provisioning_uri: str
    qr_svg_data_uri: str


class MfaConfirmResponse(BaseModel):
    mfa_enabled: bool
    recovery_codes: list[str]
    message: str


class SessionItemResponse(BaseModel):
    id: str
    family_id: str
    user_agent: str
    ip_address: str
    created_at: datetime
    expires_at: datetime
    is_current: bool


class ScopeCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_division: str = Field(min_length=2, max_length=12)
    required_permission: Permission = Permission.ANALYSIS_READ
    required_clearance: int = Field(default=1, ge=1, le=3)


class ScopeCheckResponse(BaseModel):
    allowed: bool
    reason: str
    evaluated_role: str
    evaluated_division: str
    required_permission: str
    required_clearance: int
    user_clearance: int
    user_scopes: list[str]


class AdminUpdateAccessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role
    division_scopes: list[str] = Field(max_length=20)
    clearance_level: int = Field(ge=1, le=3)
    is_active: bool


class AuditEventResponse(BaseModel):
    id: int
    event_uid: str
    actor_user_id: str | None
    actor_email: str | None
    action: str
    resource_type: str
    resource_id: str | None
    decision: str
    detail_json: str
    ip_address: str
    request_id: str
    prev_hash: str
    event_hash: str
    created_at: str


class AuditVerifyResponse(BaseModel):
    valid: bool
    total_events: int
    broken_at_event_id: int | None
    reason: str | None
    head_hash: str


class ActionMessageResponse(BaseModel):
    status: Literal["ok"]
    message: str
