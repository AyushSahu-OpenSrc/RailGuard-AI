"""Least-privilege RBAC and ABAC authorization policies."""

from enum import StrEnum


class Role(StrEnum):
    """Platform roles ordered from lowest to highest privilege."""

    VIEWER = "viewer"
    ANALYST = "analyst"
    ENGINEER_REVIEWER = "engineer_reviewer"
    SECURITY_ADMIN = "security_admin"


class Permission(StrEnum):
    """Fine-grained permission identifiers."""

    AUTH_SELF = "auth:self"
    META_READ = "meta:read"
    SCOPE_CHECK = "scope:check"
    ANALYSIS_READ = "analysis:read"
    DATASETS_GENERATE = "datasets:generate"
    ASSETS_READ = "assets:read"
    ASSETS_WRITE = "assets:write"
    REVIEW_WRITE = "review:write"
    ADMIN_USERS_READ = "admin:users:read"
    ADMIN_USERS_WRITE = "admin:users:write"
    ADMIN_AUDIT_READ = "admin:audit:read"
    ADMIN_AUDIT_VERIFY = "admin:audit:verify"


ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.VIEWER: frozenset(
        {
            Permission.AUTH_SELF,
            Permission.META_READ,
            Permission.SCOPE_CHECK,
        }
    ),
    Role.ANALYST: frozenset(
        {
            Permission.AUTH_SELF,
            Permission.META_READ,
            Permission.SCOPE_CHECK,
            Permission.ANALYSIS_READ,
            Permission.ASSETS_READ,
        }
    ),
    Role.ENGINEER_REVIEWER: frozenset(
        {
            Permission.AUTH_SELF,
            Permission.META_READ,
            Permission.SCOPE_CHECK,
            Permission.ANALYSIS_READ,
            Permission.DATASETS_GENERATE,
            Permission.ASSETS_READ,
            Permission.ASSETS_WRITE,
            Permission.REVIEW_WRITE,
        }
    ),
    Role.SECURITY_ADMIN: frozenset(
        {
            Permission.AUTH_SELF,
            Permission.META_READ,
            Permission.SCOPE_CHECK,
            Permission.ANALYSIS_READ,
            Permission.DATASETS_GENERATE,
            Permission.ASSETS_READ,
            Permission.ASSETS_WRITE,
            Permission.REVIEW_WRITE,
            Permission.ADMIN_USERS_READ,
            Permission.ADMIN_USERS_WRITE,
            Permission.ADMIN_AUDIT_READ,
            Permission.ADMIN_AUDIT_VERIFY,
        }
    ),
}

# Known railway division codes used for Phase 03 ABAC policy verification
# (Configurable placeholder list; authoritative locations arrive in Phase 05.)
KNOWN_DIVISION_CODES: frozenset[str] = frozenset({"NR", "CR", "WR", "ER", "SR", "SCR", "NCR"})


def permissions_for_role(role_value: str) -> frozenset[Permission]:
    """Return immutable permission set for a role; unknown roles get empty set."""
    try:
        role = Role(role_value)
    except ValueError:
        return frozenset()
    return ROLE_PERMISSIONS[role]


def has_permission(role_value: str, permission: Permission) -> bool:
    """Deny-by-default RBAC check."""
    return permission in permissions_for_role(role_value)


def normalize_division_scopes(scopes: list[str]) -> list[str]:
    """Normalize, deduplicate, and uppercase division scope codes."""
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in scopes:
        code = raw.strip().upper()
        if not code:
            continue
        if code not in seen:
            seen.add(code)
            cleaned.append(code)
    return cleaned


def evaluate_abac_access(
    *,
    role_value: str,
    user_scopes: list[str],
    user_clearance: int,
    target_division: str,
    required_permission: Permission,
    required_clearance: int,
    is_active: bool,
) -> tuple[bool, str]:
    """Evaluate combined RBAC + ABAC policy with deny-by-default semantics."""
    if not is_active:
        return False, "Account is deactivated."
    if not has_permission(role_value, required_permission):
        return False, f"Role '{role_value}' lacks required permission '{required_permission}'."
    if user_clearance < required_clearance:
        return (
            False,
            f"Clearance level {user_clearance} is below required level {required_clearance}.",
        )
    normalized_target = target_division.strip().upper()
    normalized_scopes = {s.strip().upper() for s in user_scopes}
    if "*" in normalized_scopes and role_value == Role.SECURITY_ADMIN.value:
        return True, "Authorized by global admin division scope."
    if normalized_target not in normalized_scopes:
        return (
            False,
            f"Division scope '{normalized_target}' is not assigned to this account.",
        )
    return True, f"Authorized for division '{normalized_target}' at clearance {user_clearance}."
