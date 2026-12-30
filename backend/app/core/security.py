"""Cryptographic helpers for Argon2id, JWT, Fernet MFA secrets, TOTP, and CSRF."""

import base64
import hashlib
import hmac
import io
import secrets
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Any

import jwt
import pyotp
import segno
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken


class TokenType(StrEnum):
    """Explicit signed token kinds preventing cross-context token confusion."""

    ACCESS = "access"
    MFA_CHALLENGE = "mfa_challenge"


_PASSWORD_HASHER = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)
_JWT_ALGORITHM = "HS256"
_COMMON_WEAK_PASSWORDS = frozenset(
    {
        "password1234",
        "password123!",
        "admin1234567",
        "qwerty123456",
        "railguard123",
        "123456789012",
    }
)


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(UTC)


def hash_password(password: str) -> str:
    """Hash a password with Argon2id."""
    return _PASSWORD_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a password against an Argon2id hash in constant time."""
    try:
        return _PASSWORD_HASHER.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def validate_password_strength(password: str) -> list[str]:
    """Return human-readable password policy failures (empty list means valid)."""
    errors: list[str] = []
    if len(password) < 12:
        errors.append("Password must be at least 12 characters long.")
    if len(password) > 128:
        errors.append("Password must not exceed 128 characters.")
    if not any(ch.isupper() for ch in password):
        errors.append("Password must include at least one uppercase letter.")
    if not any(ch.islower() for ch in password):
        errors.append("Password must include at least one lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        errors.append("Password must include at least one digit.")
    if not any(not ch.isalnum() for ch in password):
        errors.append("Password must include at least one special symbol.")
    if password.strip().lower() in _COMMON_WEAK_PASSWORDS:
        errors.append("Password is too common; choose a stronger passphrase.")
    return errors


def _derive_fernet(secret_key: str) -> Fernet:
    """Derive a domain-separated Fernet key from SECRET_KEY."""
    digest = hashlib.sha256(f"railguard-mfa-encryption-v1:{secret_key}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str, secret_key: str) -> str:
    """Encrypt sensitive MFA TOTP secrets at rest."""
    return _derive_fernet(secret_key).encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str, secret_key: str) -> str | None:
    """Decrypt a stored MFA TOTP secret; returns None if tampered or wrong key."""
    try:
        return _derive_fernet(secret_key).decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return None


def _derive_jwt_key(secret_key: str) -> bytes:
    """Derive domain-separated JWT signing key from SECRET_KEY."""
    return hashlib.sha256(f"railguard-jwt-hs256-v1:{secret_key}".encode()).digest()


def create_signed_token(
    *,
    subject: str,
    token_type: TokenType,
    secret_key: str,
    expires_minutes: int,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    """Issue a short-lived signed JWT token."""
    now = utc_now()
    payload: dict[str, Any] = {
        "sub": subject,
        "typ": token_type.value,
        "iat": int(now.timestamp()),
        "nbf": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
        "jti": secrets.token_urlsafe(16),
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, _derive_jwt_key(secret_key), algorithm=_JWT_ALGORITHM)


def decode_signed_token(
    *,
    token: str,
    expected_type: TokenType,
    secret_key: str,
) -> dict[str, Any] | None:
    """Verify signature, expiry, and token type strictly."""
    try:
        claims = jwt.decode(
            token,
            _derive_jwt_key(secret_key),
            algorithms=[_JWT_ALGORITHM],
            options={"require": ["sub", "typ", "iat", "exp", "jti"]},
        )
    except jwt.PyJWTError:
        return None
    if claims.get("typ") != expected_type.value:
        return None
    if not isinstance(claims, dict):
        return None
    return claims


def generate_refresh_token() -> str:
    """Generate a high-entropy opaque refresh token."""
    return secrets.token_urlsafe(48)


def hash_opaque_token(token: str) -> str:
    """Hash opaque refresh token using SHA-256 (stored in DB instead of plaintext)."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    """Generate a CSRF double-submit token."""
    return secrets.token_urlsafe(32)


def constant_time_equals(a: str, b: str) -> bool:
    """Compare two secrets safely in constant time."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def generate_totp_secret() -> str:
    """Generate a base32 RFC 6238 TOTP secret."""
    return pyotp.random_base32()


def build_totp_uri(secret: str, email: str, issuer: str = "RailGuard AI") -> str:
    """Build standard otpauth:// provisioning URI."""
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=issuer)


def render_qr_svg_data_uri(provisioning_uri: str) -> str:
    """Render an offline inline SVG QR code data URI (zero external requests)."""
    qr = segno.make(provisioning_uri, error="m")
    buffer = io.BytesIO()
    qr.save(buffer, kind="svg", scale=4, border=2, dark="#0F172A", light="#FFFFFF")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def verify_totp_code(secret: str, code: str) -> bool:
    """Verify a 6-digit TOTP code allowing 1 step clock drift."""
    normalized = code.strip().replace(" ", "")
    if len(normalized) != 6 or not normalized.isdigit():
        return False
    return bool(pyotp.TOTP(secret).verify(normalized, valid_window=1))


def generate_recovery_codes(count: int = 8) -> tuple[list[str], list[str]]:
    """Generate single-use recovery codes and their Argon2id hashes."""
    plaintext_codes: list[str] = []
    hashed_codes: list[str] = []
    for _ in range(count):
        raw = secrets.token_hex(5).upper()
        formatted = f"{raw[:5]}-{raw[5:]}"
        plaintext_codes.append(formatted)
        hashed_codes.append(hash_password(formatted))
    return plaintext_codes, hashed_codes


def consume_recovery_code(candidate: str, hashed_codes: list[str]) -> tuple[bool, list[str]]:
    """Check and remove a single-use recovery code if valid."""
    normalized = candidate.strip().upper().replace(" ", "")
    if len(normalized) == 10 and "-" not in normalized:
        normalized = f"{normalized[:5]}-{normalized[5:]}"
    for idx, stored_hash in enumerate(hashed_codes):
        if verify_password(normalized, stored_hash):
            remaining = [*hashed_codes[:idx], *hashed_codes[idx + 1 :]]
            return True, remaining
    return False, hashed_codes
