"""Repositório parametrizado para identidade, perfis, organizações, RBAC e auditoria."""

import hashlib
import hmac
import json
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.schemas import (
    AdminPinSetupRequest,
    AdminSecurityStatusRead,
    AdminUserPlanAssignRequest,
    AdminUserProfileItemRead,
    AdminUserProfileUpdateRequest,
    AdminUserSummaryRead,
    AdminUserSuspendRequest,
    AreaSummaryResponse,
    BranchCreateRequest,
    BranchRead,
    BranchUpdateRequest,
    ConsentCreateRequest,
    ConsentRead,
    EntitlementRead,
    MemberAddRequest,
    MemberRead,
    OpeningHoursMap,
    OrganizationCreateRequest,
    OrganizationRead,
    OrganizationUpdateRequest,
    OrganizationVerificationRequest,
    ProfileActivateRequest,
    ProfileRead,
    ProfileType,
    VirtualStoreUpdateRequest,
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
        existing_rows = self.conn.execute(
            "SELECT profile_type FROM profiles WHERE user_id = ? AND profile_type IN (?, ?)",
            (user_id, "buyer", "private_seller"),
        ).fetchall()
        existing_types = {str(row[0]) for row in existing_rows}
        now = _utc_now()
        defaults: tuple[tuple[str, str], ...] = (
            ("buyer", "marketplace_browse"),
            ("private_seller", "private_listings"),
        )

        def _provision() -> None:
            for profile_type, module_key in defaults:
                if profile_type not in existing_types:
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
                            profile_type,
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
                        id, subject_type, subject_id, module_key, status,
                        source, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        "user",
                        user_id,
                        module_key,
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
                   country_code, preferred_locale, region_label, specialties_json, created_at,
                   slug, trade_description, logo_url, banner_url, facade_url,
                   commercial_whatsapp, commercial_phone, commercial_email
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
                    slug=str(row[10]) if len(row) > 10 and row[10] else None,
                    trade_description=str(row[11]) if len(row) > 11 and row[11] else None,
                    logo_url=str(row[12]) if len(row) > 12 and row[12] else None,
                    banner_url=str(row[13]) if len(row) > 13 and row[13] else None,
                    facade_url=str(row[14]) if len(row) > 14 and row[14] else None,
                    commercial_whatsapp=str(row[15]) if len(row) > 15 and row[15] else None,
                    commercial_phone=str(row[16]) if len(row) > 16 and row[16] else None,
                    commercial_email=str(row[17]) if len(row) > 17 and row[17] else None,
                    created_at=str(row[9]),
                )
            )
        return result

    def update_virtual_store_profile(
        self, user_id: str, payload: VirtualStoreUpdateRequest
    ) -> ProfileRead:
        profiles = self.list_profiles(user_id)
        current = next(
            (p for p in profiles if p.profile_type == "independent_pro" and p.status == "active"),
            None,
        )
        if current is None:
            raise ResourceNotFoundError("Perfil de Loja Virtual (independent_pro) não ativo.")
        fields_set = payload.model_fields_set

        def _opt(field_name: str, new_val: str | None, old_val: str | None) -> str | None:
            if field_name not in fields_set:
                return old_val
            if new_val is None:
                return None
            cleaned = new_val.strip()
            return cleaned if cleaned else None

        slug_val = current.slug
        if "slug" in fields_set:
            if payload.slug and payload.slug.strip():
                candidate = _slugify(payload.slug.strip())
                clash = self.conn.execute(
                    """
                    SELECT 1 FROM profiles
                    WHERE slug = ? AND user_id != ? AND profile_type = 'independent_pro'
                    LIMIT 1
                    """,
                    (candidate, user_id),
                ).fetchone()
                if clash is not None:
                    raise BusinessRuleError("Este endereço (slug) de Loja Virtual já está em uso.")
                slug_val = candidate
            else:
                slug_val = None
        elif not slug_val:
            slug_val = _slugify(payload.display_name or current.display_name)

        specs_json = (
            json.dumps(payload.specialties, ensure_ascii=False)
            if "specialties" in fields_set and payload.specialties is not None
            else json.dumps(current.specialties, ensure_ascii=False)
        )
        now = _utc_now()

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE profiles
                SET display_name = ?, slug = ?, region_label = ?,
                    trade_description = ?, specialties_json = ?,
                    commercial_whatsapp = ?, commercial_phone = ?,
                    commercial_email = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.display_name.strip()
                    if payload.display_name is not None
                    else current.display_name,
                    slug_val,
                    _opt("region_label", payload.region_label, current.region_label),
                    _opt("trade_description", payload.trade_description, current.trade_description),
                    specs_json,
                    _opt(
                        "commercial_whatsapp",
                        payload.commercial_whatsapp,
                        current.commercial_whatsapp,
                    ),
                    _opt("commercial_phone", payload.commercial_phone, current.commercial_phone),
                    _opt("commercial_email", payload.commercial_email, current.commercial_email),
                    now,
                    current.id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=None,
            action="virtual_store.updated",
            resource_type="profile",
            resource_id=current.id,
            metadata={"fields": sorted(fields_set)},
        )
        return next(
            p for p in self.list_profiles(user_id) if p.profile_type == "independent_pro"
        )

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
                   o.responsible_name, m.role_id, o.created_at, o.state_code, o.city,
                   o.commercial_whatsapp, o.commercial_phone, o.commercial_email,
                   o.trade_description, o.opening_hours_json, o.logo_url, o.banner_url
            FROM organizations o
            INNER JOIN memberships m ON m.organization_id = o.id
            WHERE m.user_id = ? AND m.status = 'active'
            ORDER BY o.created_at ASC
            """,
            (user_id,),
        ).fetchall()
        return [self._row_to_org(r) for r in rows]

    @staticmethod
    def _parse_opening_hours(raw: Any) -> OpeningHoursMap | None:
        if not raw:
            return None
        try:
            parsed = json.loads(str(raw))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None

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
            state_code=str(r[12]) if len(r) > 12 and r[12] else None,
            city=str(r[13]) if len(r) > 13 and r[13] else None,
            commercial_whatsapp=str(r[14]) if len(r) > 14 and r[14] else None,
            commercial_phone=str(r[15]) if len(r) > 15 and r[15] else None,
            commercial_email=str(r[16]) if len(r) > 16 and r[16] else None,
            trade_description=str(r[17]) if len(r) > 17 and r[17] else None,
            opening_hours=self._parse_opening_hours(r[18]) if len(r) > 18 else None,
            logo_url=str(r[19]) if len(r) > 19 and r[19] else None,
            banner_url=str(r[20]) if len(r) > 20 and r[20] else None,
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
                    created_by_user_id, created_at, updated_at, state_code, city
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    payload.state_code.strip() if payload.state_code else None,
                    payload.city.strip() if payload.city else None,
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
                   o.responsible_name, m.role_id, o.created_at, o.state_code, o.city,
                   o.commercial_whatsapp, o.commercial_phone, o.commercial_email,
                   o.trade_description, o.opening_hours_json, o.logo_url, o.banner_url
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
        fields_set = payload.model_fields_set

        def _opt(field_name: str, new_val: str | None, old_val: str | None) -> str | None:
            if field_name not in fields_set:
                return old_val
            if new_val is None:
                return None
            cleaned = new_val.strip()
            return cleaned if cleaned else None

        opening_hours_json = (
            json.dumps(payload.opening_hours, ensure_ascii=False)
            if "opening_hours" in fields_set and payload.opening_hours is not None
            else (
                None
                if "opening_hours" in fields_set
                else (
                    json.dumps(current.opening_hours, ensure_ascii=False)
                    if current.opening_hours is not None
                    else None
                )
            )
        )

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE organizations
                SET name = ?, legal_name = ?, tax_id = ?,
                    commercial_address = ?, state_code = ?, city = ?,
                    responsible_name = ?, commercial_whatsapp = ?,
                    commercial_phone = ?, commercial_email = ?,
                    trade_description = ?, opening_hours_json = ?,
                    logo_url = ?, banner_url = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.name.strip() if payload.name is not None else current.name,
                    _opt("legal_name", payload.legal_name, current.legal_name),
                    _opt("tax_id", payload.tax_id, current.tax_id),
                    _opt("commercial_address", payload.commercial_address, current.commercial_address),
                    _opt("state_code", payload.state_code, current.state_code),
                    _opt("city", payload.city, current.city),
                    _opt("responsible_name", payload.responsible_name, current.responsible_name),
                    _opt("commercial_whatsapp", payload.commercial_whatsapp, current.commercial_whatsapp),
                    _opt("commercial_phone", payload.commercial_phone, current.commercial_phone),
                    _opt("commercial_email", payload.commercial_email, current.commercial_email),
                    _opt("trade_description", payload.trade_description, current.trade_description),
                    opening_hours_json,
                    _opt("logo_url", payload.logo_url, current.logo_url),
                    _opt("banner_url", payload.banner_url, current.banner_url),
                    now,
                    org_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=org_id,
            action="organization.updated",
            resource_type="organization",
            resource_id=org_id,
            metadata={"fields": sorted(fields_set)},
        )
        return self.get_organization_for_member(user_id, org_id)

    def list_branches(self, user_id: str, org_id: str) -> list[BranchRead]:
        self._require_membership(user_id, org_id)
        rows = self.conn.execute(
            """
            SELECT id, organization_id, name, country_code, city,
                   commercial_address, commercial_whatsapp, commercial_phone,
                   commercial_email, opening_hours_json, is_headquarters, created_at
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
                commercial_whatsapp=str(r[6]) if r[6] else None,
                commercial_phone=str(r[7]) if r[7] else None,
                commercial_email=str(r[8]) if r[8] else None,
                opening_hours=self._parse_opening_hours(r[9]),
                is_headquarters=bool(r[10]),
                created_at=str(r[11]),
            )
            for r in rows
        ]

    def create_branch(
        self, user_id: str, org_id: str, payload: BranchCreateRequest
    ) -> BranchRead:
        self._require_membership(user_id, org_id, allowed_roles=("owner", "manager"))
        branch_id = str(uuid4())
        now = _utc_now()
        hours_json = (
            json.dumps(payload.opening_hours, ensure_ascii=False)
            if payload.opening_hours is not None
            else None
        )

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO branches (
                    id, organization_id, name, country_code, city,
                    commercial_address, commercial_whatsapp, commercial_phone,
                    commercial_email, opening_hours_json, is_headquarters, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    branch_id,
                    org_id,
                    payload.name,
                    payload.country_code,
                    payload.city,
                    payload.commercial_address,
                    payload.commercial_whatsapp.strip() if payload.commercial_whatsapp else None,
                    payload.commercial_phone.strip() if payload.commercial_phone else None,
                    payload.commercial_email.strip() if payload.commercial_email else None,
                    hours_json,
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

    def update_branch(
        self, user_id: str, org_id: str, branch_id: str, payload: BranchUpdateRequest
    ) -> BranchRead:
        self._require_membership(user_id, org_id, allowed_roles=("owner", "manager"))
        existing = [b for b in self.list_branches(user_id, org_id) if b.id == branch_id]
        if not existing:
            raise ResourceNotFoundError("Branch not found")
        current = existing[0]
        now = _utc_now()
        fields_set = payload.model_fields_set

        def _opt(field_name: str, new_val: str | None, old_val: str | None) -> str | None:
            if field_name not in fields_set:
                return old_val
            if new_val is None:
                return None
            cleaned = new_val.strip()
            return cleaned if cleaned else None

        hours_json = (
            json.dumps(payload.opening_hours, ensure_ascii=False)
            if "opening_hours" in fields_set and payload.opening_hours is not None
            else (
                None
                if "opening_hours" in fields_set
                else (
                    json.dumps(current.opening_hours, ensure_ascii=False)
                    if current.opening_hours is not None
                    else None
                )
            )
        )

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE branches
                SET name = ?, city = ?, commercial_address = ?,
                    commercial_whatsapp = ?, commercial_phone = ?,
                    commercial_email = ?, opening_hours_json = ?,
                    is_headquarters = ?, updated_at = ?
                WHERE id = ? AND organization_id = ?
                """,
                (
                    payload.name.strip() if payload.name is not None else current.name,
                    payload.city.strip() if payload.city is not None else current.city,
                    _opt("commercial_address", payload.commercial_address, current.commercial_address),
                    _opt("commercial_whatsapp", payload.commercial_whatsapp, current.commercial_whatsapp),
                    _opt("commercial_phone", payload.commercial_phone, current.commercial_phone),
                    _opt("commercial_email", payload.commercial_email, current.commercial_email),
                    hours_json,
                    1
                    if (
                        payload.is_headquarters
                        if payload.is_headquarters is not None
                        else current.is_headquarters
                    )
                    else 0,
                    now,
                    branch_id,
                    org_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=org_id,
            action="branch.updated",
            resource_type="branch",
            resource_id=branch_id,
            metadata={"fields": sorted(fields_set)},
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

    @staticmethod
    def _hash_pin(pin: str) -> str:
        salt = secrets.token_hex(16)
        digest = hashlib.pbkdf2_hmac(
            "sha256", pin.encode("utf-8"), salt.encode("utf-8"), 120_000
        ).hex()
        return f"{salt}${digest}"

    @staticmethod
    def _verify_pin_hash(pin: str, stored: str) -> bool:
        if "$" not in stored:
            return False
        salt, expected_hex = stored.split("$", 1)
        computed_hex = hashlib.pbkdf2_hmac(
            "sha256", pin.encode("utf-8"), salt.encode("utf-8"), 120_000
        ).hex()
        return hmac.compare_digest(computed_hex, expected_hex)

    def get_admin_security_status(self, user_id: str) -> AdminSecurityStatusRead:
        self._require_admin(user_id)
        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        row = self.conn.execute(
            """
            SELECT pin_hash, failed_attempts, locked_until, elevated_until, last_method
            FROM admin_security_settings
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        pk_row = self.conn.execute(
            "SELECT COUNT(*) FROM passkey WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        has_passkey = bool(pk_row and int(pk_row[0]) > 0)

        if row is None:
            return AdminSecurityStatusRead(
                hasPin=False,
                hasPasskey=has_passkey,
                isElevated=False,
                elevatedUntil=None,
                failedAttempts=0,
                lockedUntil=None,
                lastMethod=None,
            )

        pin_hash = str(row[0]) if row[0] else None
        failed_attempts = int(row[1] or 0)
        locked_until = str(row[2]) if row[2] else None
        elevated_until = str(row[3]) if row[3] else None
        last_method = str(row[4]) if row[4] else None

        is_locked = bool(locked_until and locked_until > now_iso)
        is_elevated = bool(elevated_until and elevated_until > now_iso and not is_locked)

        return AdminSecurityStatusRead(
            hasPin=bool(pin_hash),
            hasPasskey=has_passkey,
            isElevated=is_elevated,
            elevatedUntil=elevated_until if is_elevated else None,
            failedAttempts=failed_attempts,
            lockedUntil=locked_until if is_locked else None,
            lastMethod=last_method,
        )

    def setup_admin_pin(
        self, user_id: str, payload: AdminPinSetupRequest
    ) -> AdminSecurityStatusRead:
        self._require_admin(user_id)
        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        elevated_iso = (now_dt + timedelta(minutes=30)).isoformat().replace("+00:00", "Z")

        row = self.conn.execute(
            "SELECT pin_hash, elevated_until FROM admin_security_settings WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        existing_hash = str(row[0]) if row and row[0] else None
        currently_elevated = bool(row and row[1] and str(row[1]) > now_iso)

        if existing_hash and not currently_elevated:
            if not payload.current_pin or not self._verify_pin_hash(
                payload.current_pin, existing_hash
            ):
                raise BusinessRuleError("PIN atual inválido ou ausente.")

        new_hash = self._hash_pin(payload.pin)

        def _upsert() -> None:
            if row is not None:
                self.conn.execute(
                    """
                    UPDATE admin_security_settings
                    SET pin_hash = ?, failed_attempts = 0, locked_until = NULL,
                        elevated_until = ?, last_method = 'pin', updated_at = ?
                    WHERE user_id = ?
                    """,
                    (new_hash, elevated_iso, now_iso, user_id),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO admin_security_settings (
                        user_id, pin_hash, failed_attempts, locked_until,
                        elevated_until, last_method, updated_at
                    )
                    VALUES (?, ?, 0, NULL, ?, 'pin', ?)
                    """,
                    (user_id, new_hash, elevated_iso, now_iso),
                )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=None,
            action="admin.pin_configured",
            resource_type="admin_security_settings",
            resource_id=user_id,
            metadata={"rotated": bool(existing_hash)},
        )
        return self.get_admin_security_status(user_id)

    def verify_admin_pin(self, user_id: str, pin: str) -> AdminSecurityStatusRead:
        self._require_admin(user_id)
        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")

        row = self.conn.execute(
            """
            SELECT pin_hash, failed_attempts, locked_until
            FROM admin_security_settings
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        if row is None or not row[0]:
            raise BusinessRuleError("PIN de administrador ainda não foi configurado.")

        pin_hash = str(row[0])
        failed_attempts = int(row[1] or 0)
        locked_until = str(row[2]) if row[2] else None
        if locked_until and locked_until > now_iso:
            raise BusinessRuleError(
                "Acesso admin temporariamente bloqueado por tentativas inválidas. "
                "Aguarde 15 minutos ou use Reconhecimento Facial (Passkey)."
            )

        if not self._verify_pin_hash(pin, pin_hash):
            next_attempts = failed_attempts + 1
            next_locked = (
                (now_dt + timedelta(minutes=15)).isoformat().replace("+00:00", "Z")
                if next_attempts >= 5
                else None
            )

            def _record_fail() -> None:
                self.conn.execute(
                    """
                    UPDATE admin_security_settings
                    SET failed_attempts = ?, locked_until = ?, elevated_until = NULL,
                        updated_at = ?
                    WHERE user_id = ?
                    """,
                    (next_attempts, next_locked, now_iso, user_id),
                )
                self.conn.commit()

            run_with_lock_retry(_record_fail)
            self.record_audit_log(
                actor_user_id=user_id,
                organization_id=None,
                action="admin.stepup_pin_failed",
                resource_type="admin_security_settings",
                resource_id=user_id,
                metadata={"failed_attempts": next_attempts, "locked": bool(next_locked)},
            )
            if next_locked:
                raise BusinessRuleError(
                    "PIN incorreto 5 vezes seguidas. Bloqueado por 15 minutos."
                )
            remaining = 5 - next_attempts
            raise BusinessRuleError(
                f"PIN incorreto. Restam {remaining} tentativa(s) antes do bloqueio."
            )

        elevated_iso = (now_dt + timedelta(minutes=30)).isoformat().replace("+00:00", "Z")

        def _grant() -> None:
            self.conn.execute(
                """
                UPDATE admin_security_settings
                SET failed_attempts = 0, locked_until = NULL, elevated_until = ?,
                    last_method = 'pin', updated_at = ?
                WHERE user_id = ?
                """,
                (elevated_iso, now_iso, user_id),
            )
            self.conn.commit()

        run_with_lock_retry(_grant)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=None,
            action="admin.stepup_pin_verified",
            resource_type="admin_security_settings",
            resource_id=user_id,
            metadata={"elevated_until": elevated_iso},
        )
        return self.get_admin_security_status(user_id)

    def mark_admin_passkey_elevated(self, user_id: str) -> AdminSecurityStatusRead:
        self._require_admin(user_id)
        pk_row = self.conn.execute(
            "SELECT COUNT(*) FROM passkey WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if not pk_row or int(pk_row[0]) == 0:
            raise BusinessRuleError(
                "Nenhuma Passkey / Reconhecimento Facial vinculado a esta conta admin."
            )

        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        elevated_iso = (now_dt + timedelta(minutes=30)).isoformat().replace("+00:00", "Z")
        existing = self.conn.execute(
            "SELECT user_id FROM admin_security_settings WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        def _upsert() -> None:
            if existing is not None:
                self.conn.execute(
                    """
                    UPDATE admin_security_settings
                    SET failed_attempts = 0, locked_until = NULL, elevated_until = ?,
                        last_method = 'passkey', updated_at = ?
                    WHERE user_id = ?
                    """,
                    (elevated_iso, now_iso, user_id),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO admin_security_settings (
                        user_id, pin_hash, failed_attempts, locked_until,
                        elevated_until, last_method, updated_at
                    )
                    VALUES (?, NULL, 0, NULL, ?, 'passkey', ?)
                    """,
                    (user_id, elevated_iso, now_iso),
                )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        self.record_audit_log(
            actor_user_id=user_id,
            organization_id=None,
            action="admin.stepup_passkey_verified",
            resource_type="admin_security_settings",
            resource_id=user_id,
            metadata={"elevated_until": elevated_iso},
        )
        return self.get_admin_security_status(user_id)

    def lock_admin_session(self, user_id: str) -> AdminSecurityStatusRead:
        self._require_admin(user_id)
        now_iso = _utc_now()

        def _lock() -> None:
            self.conn.execute(
                """
                UPDATE admin_security_settings
                SET elevated_until = NULL, updated_at = ?
                WHERE user_id = ?
                """,
                (now_iso, user_id),
            )
            self.conn.commit()

        run_with_lock_retry(_lock)
        return self.get_admin_security_status(user_id)

    def _build_admin_user_summary(self, user_row: Any) -> AdminUserSummaryRead:
        uid = str(user_row[0])
        prof_rows = self.conn.execute(
            """
            SELECT profile_type, status, country_code, created_at
            FROM profiles
            WHERE user_id = ?
            ORDER BY created_at ASC
            """,
            (uid,),
        ).fetchall()
        profiles_list = [
            AdminUserProfileItemRead(
                profileType=str(p[0]),
                status=str(p[1]),
                countryCode=str(p[2]),
                createdAt=str(p[3]),
            )
            for p in prof_rows
        ]
        now_iso = _utc_now()
        sub_row = self.conn.execute(
            """
            SELECT plan_code FROM subscriptions
            WHERE user_id = ? AND status = 'active' AND expires_at > ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (uid, now_iso),
        ).fetchone()
        pk_row = self.conn.execute(
            "SELECT COUNT(*) FROM passkey WHERE user_id = ?",
            (uid,),
        ).fetchone()
        non_admin_profiles = [p for p in profiles_list if p.profile_type != "admin"]
        is_suspended = bool(non_admin_profiles) and all(
            p.status == "suspended" for p in non_admin_profiles
        )
        raw_created = user_row[4]
        if isinstance(raw_created, (int, float)):
            created_iso = (
                datetime.fromtimestamp(raw_created / 1000, tz=UTC)
                .isoformat()
                .replace("+00:00", "Z")
            )
        else:
            created_iso = str(raw_created)

        return AdminUserSummaryRead(
            id=uid,
            name=str(user_row[1]),
            email=str(user_row[2]),
            emailVerified=bool(user_row[3]),
            createdAt=created_iso,
            profiles=profiles_list,
            activePlanCode=str(sub_row[0]) if sub_row else None,
            passkeyCount=int(pk_row[0]) if pk_row else 0,
            isSuspended=is_suspended,
        )

    def admin_list_users(
        self,
        admin_user_id: str,
        *,
        q: str | None = None,
        profile_type: str | None = None,
    ) -> list[AdminUserSummaryRead]:
        self._require_admin(admin_user_id)
        conditions: list[str] = []
        params: list[Any] = []
        if q and q.strip():
            like = f"%{q.strip()}%"
            conditions.append("(LOWER(u.name) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?))")
            params.extend([like, like])
        if profile_type and profile_type.strip():
            conditions.append(
                "EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = u.id AND p.profile_type = ?)"
            )
            params.append(profile_type.strip())

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        rows = self.conn.execute(
            f"""
            SELECT u.id, u.name, u.email, u.email_verified, u.created_at
            FROM user u
            {where_sql}
            ORDER BY u.created_at DESC
            LIMIT 200
            """,
            tuple(params),
        ).fetchall()
        return [self._build_admin_user_summary(r) for r in rows]

    def _get_admin_user_or_404(self, target_user_id: str) -> Any:
        row = self.conn.execute(
            "SELECT id, name, email, email_verified, created_at FROM user WHERE id = ?",
            (target_user_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("User not found")
        return row

    def admin_update_user_profile(
        self,
        admin_user_id: str,
        target_user_id: str,
        payload: AdminUserProfileUpdateRequest,
    ) -> AdminUserSummaryRead:
        self._require_admin(admin_user_id)
        target_row = self._get_admin_user_or_404(target_user_id)
        if (
            target_user_id == admin_user_id
            and payload.profile_type == "admin"
            and payload.status != "active"
        ):
            raise BusinessRuleError("Admin não pode revogar ou suspender o próprio perfil admin.")

        now_iso = _utc_now()
        existing = self.conn.execute(
            "SELECT id FROM profiles WHERE user_id = ? AND profile_type = ?",
            (target_user_id, payload.profile_type),
        ).fetchone()

        def _upsert() -> None:
            if existing is not None:
                self.conn.execute(
                    "UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?",
                    (payload.status, now_iso, str(existing[0])),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO profiles (
                        id, user_id, profile_type, status, display_name,
                        country_code, preferred_locale, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, 'BR', 'pt-BR', ?, ?)
                    """,
                    (
                        str(uuid4()),
                        target_user_id,
                        payload.profile_type,
                        payload.status,
                        str(target_row[1]),
                        now_iso,
                        now_iso,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        self.record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="admin.user_profile_updated",
            resource_type="user",
            resource_id=target_user_id,
            metadata={"profile_type": payload.profile_type, "status": payload.status},
        )
        return self._build_admin_user_summary(target_row)

    def admin_set_user_suspended(
        self,
        admin_user_id: str,
        target_user_id: str,
        payload: AdminUserSuspendRequest,
    ) -> AdminUserSummaryRead:
        self._require_admin(admin_user_id)
        target_row = self._get_admin_user_or_404(target_user_id)
        if target_user_id == admin_user_id and payload.suspended:
            raise BusinessRuleError("Admin não pode suspender a própria conta.")

        now_iso = _utc_now()
        next_status = "suspended" if payload.suspended else "active"

        def _apply() -> None:
            self.conn.execute(
                """
                UPDATE profiles
                SET status = ?, updated_at = ?
                WHERE user_id = ? AND profile_type != 'admin'
                """,
                (next_status, now_iso, target_user_id),
            )
            if payload.suspended:
                self.conn.execute(
                    "DELETE FROM session WHERE user_id = ?",
                    (target_user_id,),
                )
            self.conn.commit()

        run_with_lock_retry(_apply)
        self.record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="admin.user_suspension_changed",
            resource_type="user",
            resource_id=target_user_id,
            metadata={"suspended": payload.suspended, "reason": payload.reason},
        )
        return self._build_admin_user_summary(target_row)

    def admin_assign_user_plan(
        self,
        admin_user_id: str,
        target_user_id: str,
        payload: AdminUserPlanAssignRequest,
    ) -> AdminUserSummaryRead:
        self._require_admin(admin_user_id)
        target_row = self._get_admin_user_or_404(target_user_id)
        plan_row = self.conn.execute(
            "SELECT code, billing_cycle FROM plans WHERE code = ?",
            (payload.plan_code,),
        ).fetchone()
        if plan_row is None:
            raise ResourceNotFoundError(f"Plano '{payload.plan_code}' não encontrado.")

        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        expires_iso = (
            (now_dt + timedelta(days=payload.duration_days)).isoformat().replace("+00:00", "Z")
        )
        sub_id = str(uuid4())

        def _assign() -> None:
            self.conn.execute(
                """
                UPDATE subscriptions
                SET status = 'cancelled', updated_at = ?
                WHERE user_id = ? AND status = 'active'
                """,
                (now_iso, target_user_id),
            )
            self.conn.execute(
                """
                INSERT INTO subscriptions (
                    id, user_id, organization_id, plan_code, status,
                    starts_at, expires_at, grace_until, auto_renew,
                    is_sandbox, created_at, updated_at
                )
                VALUES (?, ?, NULL, ?, 'active', ?, ?, NULL, 0, 1, ?, ?)
                """,
                (
                    sub_id,
                    target_user_id,
                    payload.plan_code,
                    now_iso,
                    expires_iso,
                    now_iso,
                    now_iso,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_assign)
        self.record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="admin.user_plan_assigned",
            resource_type="user",
            resource_id=target_user_id,
            metadata={"plan_code": payload.plan_code, "duration_days": payload.duration_days},
        )
        return self._build_admin_user_summary(target_row)
