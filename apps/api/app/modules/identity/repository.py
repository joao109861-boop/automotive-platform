"""Repositório parametrizado para identidade, perfis, organizações, RBAC e auditoria."""

import json
import re
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.schemas import (
    AreaSummaryResponse,
    BranchCreateRequest,
    BranchRead,
    ConsentCreateRequest,
    ConsentRead,
    EntitlementRead,
    MemberAddRequest,
    MemberRead,
    OrganizationCreateRequest,
    OrganizationRead,
    OrganizationUpdateRequest,
    OrganizationVerificationRequest,
    ProfileActivateRequest,
    ProfileRead,
    ProfileType,
)

PROFILE_MODULE_MAP: dict[str, str] = {
    "buyer": "marketplace_browse",
    "private_seller": "private_listings",
    "independent_pro": "pro_storefront",
    "dealer": "dealer_showroom",
    "workshop": "workshop_portal",
    "parts_supplier": "parts_portal",
    "insurance_broker": "insurance_portal",
    "admin": "platform_admin",
}

ORG_TYPE_TO_MODULE: dict[str, str] = {
    "dealer": "dealer_showroom",
    "workshop": "workshop_portal",
    "parts_supplier": "parts_portal",
    "insurance_broker": "insurance_portal",
}

PROFILE_PERMISSIONS_MAP: dict[str, list[str]] = {
    "buyer": ["marketplace:search", "favorites:write", "garage:own"],
    "private_seller": ["listing:draft", "listing:publish_package", "offers:receive"],
    "independent_pro": ["listing:unlimited_sandbox", "pro:profile", "offers:receive"],
    "dealer": ["org:read", "org:write", "branch:manage", "members:manage", "b2b:exchange"],
    "workshop": ["org:read", "org:write", "service_quotes:manage", "appointments:manage"],
    "parts_supplier": ["org:read", "org:write", "parts_leads:receive", "parts_quotes:send"],
    "insurance_broker": ["org:read", "org:write", "insurance_quotes:respond"],
    "admin": ["admin:verify_org", "admin:audit_read", "admin:plans_config"],
}

ROLE_SEEDS: list[tuple[str, str, str]] = [
    ("owner", "organization", "Organization owner with full tenant access"),
    ("manager", "organization", "Organization manager for operations and branches"),
    ("member", "organization", "Organization standard member"),
    ("admin", "platform", "Platform administrator"),
    ("moderator", "platform", "Platform content and compliance moderator"),
]

PERMISSION_SEEDS: list[tuple[str, str]] = [
    ("org:read", "Read private organization data"),
    ("org:write", "Update private organization data"),
    ("branch:manage", "Create and manage organization branches"),
    ("members:manage", "Manage organization memberships"),
    ("admin:verify_org", "Approve or reject organization verification"),
]

ROLE_PERMISSION_SEEDS: list[tuple[str, str]] = [
    ("owner", "org:read"),
    ("owner", "org:write"),
    ("owner", "branch:manage"),
    ("owner", "members:manage"),
    ("manager", "org:read"),
    ("manager", "org:write"),
    ("manager", "branch:manage"),
    ("member", "org:read"),
    ("admin", "admin:verify_org"),
]


class PermissionDeniedError(Exception):
    """Lançada quando o usuário autenticado não possui perfil, vínculo ou permissão."""


class ResourceNotFoundError(Exception):
    """Lançada quando o recurso solicitado não existe."""


class BusinessRuleError(Exception):
    """Lançada quando uma regra de domínio impede a operação (ex.: verificar sem endereço)."""


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _slugify(value: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-") or "org"
    return f"{base[:48]}-{uuid4().hex[:6]}"


class IdentityRepository:
    """Operações SQL parametrizadas de identidade e controle de acesso multi-tenant."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def ensure_rbac_seeds(self) -> None:
        def _seed() -> None:
            for role_id, scope, desc in ROLE_SEEDS:
                self.conn.execute(
                    "INSERT OR IGNORE INTO roles (id, scope, description) VALUES (?, ?, ?)",
                    (role_id, scope, desc),
                )
            for perm_id, desc in PERMISSION_SEEDS:
                self.conn.execute(
                    "INSERT OR IGNORE INTO permissions (id, description) VALUES (?, ?)",
                    (perm_id, desc),
                )
            for role_id, perm_id in ROLE_PERMISSION_SEEDS:
                self.conn.execute(
                    "INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
                    (role_id, perm_id),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def record_audit_log(
        self,
        *,
        actor_user_id: str | None,
        organization_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        now = _utc_now()
        meta_json = json.dumps(metadata, ensure_ascii=False) if metadata else None

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO audit_logs (
                    id, actor_user_id, organization_id, action,
                    resource_type, resource_id, metadata_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    actor_user_id,
                    organization_id,
                    action,
                    resource_type,
                    resource_id,
                    meta_json,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)

    def ensure_default_buyer_profile(self, user_id: str, display_name: str) -> None:
        existing = self.conn.execute(
            "SELECT id FROM profiles WHERE user_id = ? AND profile_type = ?",
            (user_id, "buyer"),
        ).fetchone()
        now = _utc_now()

        def _provision() -> None:
            if existing is None:
                self.conn.execute(
                    """
                    INSERT INTO profiles (
                        id, user_id, profile_type, status, display_name,
                        country_code, preferred_locale, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        user_id,
                        "buyer",
                        "active",
                        display_name,
                        "BR",
                        "pt-BR",
                        now,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT OR IGNORE INTO entitlements (
                    id, subject_type, subject_id, module_key, status, source, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    "user",
                    user_id,
                    "marketplace_browse",
                    "active",
                    "default_free",
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_provision)

    def list_profiles(self, user_id: str) -> list[ProfileRead]:
        rows = self.conn.execute(
            """
            SELECT id, user_id, profile_type, status, display_name,
                   country_code, preferred_locale, region_label, specialties_json, created_at
            FROM profiles
            WHERE user_id = ?
            ORDER BY created_at ASC
            """,
            (user_id,),
        ).fetchall()
        result: list[ProfileRead] = []
        for row in rows:
            specs = json.loads(row[8]) if row[8] else []
            result.append(
                ProfileRead(
                    id=str(row[0]),
                    user_id=str(row[1]),
                    profile_type=row[2],
                    status=str(row[3]),
                    display_name=str(row[4]),
                    country_code=row[5],
                    preferred_locale=row[6],
                    region_label=str(row[7]) if row[7] else None,
                    specialties=specs,
                    created_at=str(row[9]),
                )
            )
        return result

    def activate_profile(
        self,
        user_id: str,
        default_display_name: str,
        payload: ProfileActivateRequest,
    ) -> ProfileRead:
        if payload.profile_type == "admin":
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=None,
                action="auth.access_denied",
                resource_type="profile",
                resource_id="admin",
                metadata={"reason": "self_activation_admin_forbidden"},
            )
            raise PermissionDeniedError("Admin profile cannot be self-activated")

        if payload.profile_type not in PROFILE_MODULE_MAP:
            raise BusinessRuleError(f"Unsupported profile type: {payload.profile_type}")

        now = _utc_now()
        display_name = payload.display_name or default_display_name
        specialties_json = json.dumps(payload.specialties, ensure_ascii=False)
        module_key = PROFILE_MODULE_MAP[payload.profile_type]
        source = "default_free" if payload.profile_type == "buyer" else "sandbox_plan"
        ent_status = "active" if payload.profile_type == "buyer" else "sandbox"

        existing = self.conn.execute(
            "SELECT id FROM profiles WHERE user_id = ? AND profile_type = ?",
            (user_id, payload.profile_type),
        ).fetchone()
        profile_id = str(existing[0]) if existing else str(uuid4())

        def _upsert() -> None:
            if existing is None:
                self.conn.execute(
                    """
                    INSERT INTO profiles (
                        id, user_id, profile_type, status, display_name,
                        country_code, preferred_locale, region_label, specialties_json,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        profile_id,
                        user_id,
                        payload.profile_type,
                        "active",
                        display_name,
                        payload.country_code,
                        payload.preferred_locale,
                        payload.region_label,
                        specialties_json,
                        now,
                        now,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    UPDATE profiles
                    SET display_name = ?, country_code = ?, preferred_locale = ?,
                        region_label = ?, specialties_json = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        display_name,
                        payload.country_code,
                        payload.preferred_locale,
                        payload.region_label,
                        specialties_json,
                        now,
                        profile_id,
                    ),
                )

            self.conn.execute(
                """
                INSERT OR IGNORE INTO entitlements (
                    id, subject_type, subject_id, module_key, status, source, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (str(uuid4()), "user", user_id, module_key, ent_status, source, now, now),
            )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=None,
            action="profile.activated",
            resource_type="profile",
            resource_id=profile_id,
            metadata={"profile_type": payload.profile_type},
        )
        return [p for p in self.list_profiles(user_id) if p.id == profile_id][0]

    def record_consent(self, user_id: str, payload: ConsentCreateRequest) -> ConsentRead:
        consent_id = str(uuid4())
        now = _utc_now()

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO user_consents (
                    id, user_id, consent_type, granted, policy_version, country_code, recorded_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    consent_id,
                    user_id,
                    payload.consent_type,
                    1 if payload.granted else 0,
                    payload.policy_version,
                    payload.country_code,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        return ConsentRead(
            id=consent_id,
            consent_type=payload.consent_type,
            granted=payload.granted,
            policy_version=payload.policy_version,
            country_code=payload.country_code,
            recorded_at=now,
        )

    def list_consents(self, user_id: str) -> list[ConsentRead]:
        rows = self.conn.execute(
            """
            SELECT id, consent_type, granted, policy_version, country_code, recorded_at
            FROM user_consents
            WHERE user_id = ?
            ORDER BY recorded_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [
            ConsentRead(
                id=str(r[0]),
                consent_type=r[1],
                granted=bool(r[2]),
                policy_version=str(r[3]),
                country_code=r[4],
                recorded_at=str(r[5]),
            )
            for r in rows
        ]

    def list_user_entitlements(self, user_id: str) -> list[EntitlementRead]:
        rows = self.conn.execute(
            """
            SELECT id, subject_type, subject_id, module_key, status, source, expires_at
            FROM entitlements
            WHERE (subject_type = 'user' AND subject_id = ?)
               OR (subject_type = 'organization' AND subject_id IN (
                    SELECT organization_id FROM memberships WHERE user_id = ? AND status = 'active'
               ))
            ORDER BY created_at ASC
            """,
            (user_id, user_id),
        ).fetchall()
        return [
            EntitlementRead(
                id=str(r[0]),
                subject_type=r[1],
                subject_id=str(r[2]),
                module_key=str(r[3]),
                status=str(r[4]),
                source=str(r[5]),
                expires_at=str(r[6]) if r[6] else None,
            )
            for r in rows
        ]

    def list_user_organizations(self, user_id: str) -> list[OrganizationRead]:
        rows = self.conn.execute(
            """
            SELECT o.id, o.slug, o.org_type, o.name, o.legal_name, o.tax_id,
                   o.country_code, o.verification_status, o.commercial_address,
                   o.responsible_name, m.role_id, o.created_at
            FROM organizations o
            INNER JOIN memberships m ON m.organization_id = o.id
            WHERE m.user_id = ? AND m.status = 'active'
            ORDER BY o.created_at ASC
            """,
            (user_id,),
        ).fetchall()
        return [self._row_to_org(r) for r in rows]

    def _row_to_org(self, r: Any) -> OrganizationRead:
        return OrganizationRead(
            id=str(r[0]),
            slug=str(r[1]),
            org_type=r[2],
            name=str(r[3]),
            legal_name=str(r[4]) if r[4] else None,
            tax_id=str(r[5]) if r[5] else None,
            country_code=r[6],
            verification_status=r[7],
            commercial_address=str(r[8]) if r[8] else None,
            responsible_name=str(r[9]) if r[9] else None,
            my_role=r[10],
            created_at=str(r[11]),
        )

    def create_organization(
        self, user_id: str, payload: OrganizationCreateRequest
    ) -> OrganizationRead:
        self.ensure_rbac_seeds()
        org_id = str(uuid4())
        slug = _slugify(payload.name)
        now = _utc_now()
        module_key = ORG_TYPE_TO_MODULE[payload.org_type]

        def _create() -> None:
            self.conn.execute(
                """
                INSERT INTO organizations (
                    id, slug, org_type, name, legal_name, tax_id, country_code,
                    verification_status, commercial_address, responsible_name,
                    created_by_user_id, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    org_id,
                    slug,
                    payload.org_type,
                    payload.name,
                    payload.legal_name,
                    payload.tax_id,
                    payload.country_code,
                    "unverified",
                    payload.commercial_address,
                    payload.responsible_name,
                    user_id,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO memberships (
                    id, organization_id, user_id, role_id, branch_id, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (str(uuid4()), org_id, user_id, "owner", None, "active", now, now),
            )
            self.conn.execute(
                """
                INSERT OR IGNORE INTO entitlements (
                    id, subject_type, subject_id, module_key, status, source, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    "organization",
                    org_id,
                    module_key,
                    "sandbox",
                    "sandbox_plan",
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_create)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=org_id,
            action="organization.created",
            resource_type="organization",
            resource_id=org_id,
            metadata={"org_type": payload.org_type},
        )
        return self.get_organization_for_member(user_id, org_id)

    def _require_membership(
        self, user_id: str, org_id: str, allowed_roles: tuple[str, ...] | None = None
    ) -> str:
        org_row = self.conn.execute(
            "SELECT id FROM organizations WHERE id = ?",
            (org_id,),
        ).fetchone()
        if org_row is None:
            raise ResourceNotFoundError("Organization not found")

        mem_row = self.conn.execute(
            """
            SELECT role_id FROM memberships
            WHERE organization_id = ? AND user_id = ? AND status = 'active'
            """,
            (org_id, user_id),
        ).fetchone()
        if mem_row is None:
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=org_id,
                action="auth.access_denied",
                resource_type="organization",
                resource_id=org_id,
                metadata={"reason": "not_a_member"},
            )
            raise PermissionDeniedError("You do not belong to this organization")

        role_id = str(mem_row[0])
        if allowed_roles is not None and role_id not in allowed_roles:
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=org_id,
                action="auth.access_denied",
                resource_type="organization",
                resource_id=org_id,
                metadata={"reason": "insufficient_org_role", "role_id": role_id},
            )
            raise PermissionDeniedError("Insufficient organization role")
        return role_id

    def get_organization_for_member(self, user_id: str, org_id: str) -> OrganizationRead:
        self._require_membership(user_id, org_id)
        row = self.conn.execute(
            """
            SELECT o.id, o.slug, o.org_type, o.name, o.legal_name, o.tax_id,
                   o.country_code, o.verification_status, o.commercial_address,
                   o.responsible_name, m.role_id, o.created_at
            FROM organizations o
            INNER JOIN memberships m ON m.organization_id = o.id
            WHERE o.id = ? AND m.user_id = ? AND m.status = 'active'
            """,
            (org_id, user_id),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Organization not found")
        return self._row_to_org(row)

    def update_organization(
        self, user_id: str, org_id: str, payload: OrganizationUpdateRequest
    ) -> OrganizationRead:
        self._require_membership(user_id, org_id, allowed_roles=("owner", "manager"))
        current = self.get_organization_for_member(user_id, org_id)
        now = _utc_now()

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE organizations
                SET name = ?, legal_name = ?, tax_id = ?,
                    commercial_address = ?, responsible_name = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.name if payload.name is not None else current.name,
                    payload.legal_name if payload.legal_name is not None else current.legal_name,
                    payload.tax_id if payload.tax_id is not None else current.tax_id,
                    (
                        payload.commercial_address
                        if payload.commercial_address is not None
                        else current.commercial_address
                    ),
                    (
                        payload.responsible_name
                        if payload.responsible_name is not None
                        else current.responsible_name
                    ),
                    now,
                    org_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        return self.get_organization_for_member(user_id, org_id)

    def list_branches(self, user_id: str, org_id: str) -> list[BranchRead]:
        self._require_membership(user_id, org_id)
        rows = self.conn.execute(
            """
            SELECT id, organization_id, name, country_code, city,
                   commercial_address, is_headquarters, created_at
            FROM branches
            WHERE organization_id = ?
            ORDER BY is_headquarters DESC, created_at ASC
            """,
            (org_id,),
        ).fetchall()
        return [
            BranchRead(
                id=str(r[0]),
                organization_id=str(r[1]),
                name=str(r[2]),
                country_code=r[3],
                city=str(r[4]),
                commercial_address=str(r[5]) if r[5] else None,
                is_headquarters=bool(r[6]),
                created_at=str(r[7]),
            )
            for r in rows
        ]

    def create_branch(
        self, user_id: str, org_id: str, payload: BranchCreateRequest
    ) -> BranchRead:
        self._require_membership(user_id, org_id, allowed_roles=("owner", "manager"))
        branch_id = str(uuid4())
        now = _utc_now()

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO branches (
                    id, organization_id, name, country_code, city,
                    commercial_address, is_headquarters, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    branch_id,
                    org_id,
                    payload.name,
                    payload.country_code,
                    payload.city,
                    payload.commercial_address,
                    1 if payload.is_headquarters else 0,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=org_id,
            action="branch.created",
            resource_type="branch",
            resource_id=branch_id,
            metadata={"city": payload.city},
        )
        return [b for b in self.list_branches(user_id, org_id) if b.id == branch_id][0]

    def list_members(self, user_id: str, org_id: str) -> list[MemberRead]:
        self._require_membership(user_id, org_id)
        rows = self.conn.execute(
            """
            SELECT m.id, m.organization_id, m.user_id, u.name, u.email,
                   m.role_id, m.branch_id, m.status
            FROM memberships m
            INNER JOIN user u ON u.id = m.user_id
            WHERE m.organization_id = ?
            ORDER BY m.created_at ASC
            """,
            (org_id,),
        ).fetchall()
        return [
            MemberRead(
                id=str(r[0]),
                organization_id=str(r[1]),
                user_id=str(r[2]),
                user_name=str(r[3]),
                user_email=str(r[4]),
                role_id=str(r[5]),
                branch_id=str(r[6]) if r[6] else None,
                status=str(r[7]),
            )
            for r in rows
        ]

    def add_member(
        self, actor_user_id: str, org_id: str, payload: MemberAddRequest
    ) -> MemberRead:
        self._require_membership(actor_user_id, org_id, allowed_roles=("owner",))
        self.ensure_rbac_seeds()
        target_user = self.conn.execute(
            "SELECT id, name, email FROM user WHERE lower(email) = lower(?)",
            (payload.email.strip(),),
        ).fetchone()
        if target_user is None:
            raise ResourceNotFoundError("Target user not found for email")

        target_user_id = str(target_user[0])
        now = _utc_now()
        mem_id = str(uuid4())

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO memberships (
                    id, organization_id, user_id, role_id, branch_id, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(organization_id, user_id) DO UPDATE SET
                    role_id = excluded.role_id,
                    branch_id = excluded.branch_id,
                    status = 'active',
                    updated_at = excluded.updated_at
                """,
                (
                    mem_id,
                    org_id,
                    target_user_id,
                    payload.role_id,
                    payload.branch_id,
                    "active",
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        self.record_audit_log(
            actor_user_id=actor_user_id,
            organization_id=org_id,
            action="membership.upserted",
            resource_type="membership",
            resource_id=target_user_id,
            metadata={"role_id": payload.role_id},
        )
        members = self.list_members(actor_user_id, org_id)
        return [m for m in members if m.user_id == target_user_id][0]

    def get_area_summary(self, user_id: str, profile_type: ProfileType) -> AreaSummaryResponse:
        matching_profiles = [
            p for p in self.list_profiles(user_id) if p.profile_type == profile_type
        ]
        if not matching_profiles or matching_profiles[0].status != "active":
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=None,
                action="auth.access_denied",
                resource_type="area",
                resource_id=profile_type,
                metadata={"reason": "profile_not_active"},
            )
            raise PermissionDeniedError(f"Profile '{profile_type}' is not active for this account")

        required_module = PROFILE_MODULE_MAP[profile_type]
        all_entitlements = self.list_user_entitlements(user_id)
        ent = next(
            (
                e
                for e in all_entitlements
                if e.module_key == required_module and e.status in ("active", "sandbox")
            ),
            None,
        )
        if ent is None:
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=None,
                action="auth.access_denied",
                resource_type="area",
                resource_id=profile_type,
                metadata={"reason": "missing_entitlement", "module": required_module},
            )
            raise PermissionDeniedError(f"Entitlement '{required_module}' is required")

        orgs: list[OrganizationRead] = []
        all_branches: list[BranchRead] = []
        if profile_type in ORG_TYPE_TO_MODULE:
            orgs = [o for o in self.list_user_organizations(user_id) if o.org_type == profile_type]
            for org in orgs:
                all_branches.extend(self.list_branches(user_id, org.id))

        return AreaSummaryResponse(
            profile_type=profile_type,
            profile=matching_profiles[0],
            required_module=required_module,
            entitlement_status=ent.status,
            allowed_permissions=PROFILE_PERMISSIONS_MAP.get(profile_type, []),
            organizations=orgs,
            branches=all_branches,
        )

    def _require_admin(self, user_id: str) -> None:
        admin_profiles = [
            p
            for p in self.list_profiles(user_id)
            if p.profile_type == "admin" and p.status == "active"
        ]
        if not admin_profiles:
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=None,
                action="auth.access_denied",
                resource_type="admin_console",
                resource_id="platform",
                metadata={"reason": "admin_profile_required"},
            )
            raise PermissionDeniedError("Platform admin profile required")

    def list_organizations_admin(self, admin_user_id: str) -> list[OrganizationRead]:
        self._require_admin(admin_user_id)
        rows = self.conn.execute(
            """
            SELECT id, slug, org_type, name, legal_name, tax_id,
                   country_code, verification_status, commercial_address,
                   responsible_name, NULL, created_at
            FROM organizations
            ORDER BY created_at DESC
            """
        ).fetchall()
        return [self._row_to_org(r) for r in rows]

    def verify_organization_admin(
        self,
        admin_user_id: str,
        org_id: str,
        payload: OrganizationVerificationRequest,
    ) -> OrganizationRead:
        self._require_admin(admin_user_id)
        row = self.conn.execute(
            """
            SELECT id, slug, org_type, name, legal_name, tax_id,
                   country_code, verification_status, commercial_address,
                   responsible_name, NULL, created_at
            FROM organizations
            WHERE id = ?
            """,
            (org_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Organization not found")

        org = self._row_to_org(row)
        if (
            payload.verification_status == "verified"
            and org.org_type == "dealer"
            and not (org.commercial_address and org.commercial_address.strip())
        ):
            raise BusinessRuleError(
                "Physical dealer verification requires commercial_address to be filled"
            )

        now = _utc_now()

        def _update() -> None:
            self.conn.execute(
                "UPDATE organizations SET verification_status = ?, updated_at = ? WHERE id = ?",
                (payload.verification_status, now, org_id),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        self.record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=org_id,
            action="admin.organization_verification_updated",
            resource_type="organization",
            resource_id=org_id,
            metadata={
                "verification_status": payload.verification_status,
                "reason": payload.reason,
            },
        )
        updated_row = self.conn.execute(
            """
            SELECT id, slug, org_type, name, legal_name, tax_id,
                   country_code, verification_status, commercial_address,
                   responsible_name, NULL, created_at
            FROM organizations
            WHERE id = ?
            """,
            (org_id,),
        ).fetchone()
        return self._row_to_org(updated_row)
