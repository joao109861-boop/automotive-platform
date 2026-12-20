"""Repositório SQL de Hierarquia, RBAC configurável, Mapas e Verificação Física."""

from __future__ import annotations

import json
import math
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

import httpx

from app.core.config import Settings
from app.core.database import run_with_lock_retry
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.org_hierarchy.constants import (
    ALL_ORG_PERMISSION_KEYS,
    DEFAULT_ORG_ROLES,
    FORBIDDEN_CORPORATE_DOC_TERMS,
    ORG_PERMISSION_CATALOG,
    SANDBOX_GEO_PRESETS,
)
from app.modules.org_hierarchy.schemas import (
    BranchLocationRead,
    BranchLocationUpsertRequest,
    BranchPhysicalVerificationRead,
    BranchPhysicalVerificationReviewRequest,
    BranchPhysicalVerificationSubmitRequest,
    EffectivePermissionsPreviewRequest,
    EffectivePermissionsPreviewResponse,
    GeocodeCandidateRead,
    GeocodeSource,
    HierarchyLinkUpdateRequest,
    OrgAuditLogRead,
    OrgBranchSummaryRead,
    OrgCustomRoleCreateRequest,
    OrgCustomRoleRead,
    OrgCustomRoleUpdateRequest,
    OrgHierarchyOverviewResponse,
    OrgMemberAddByEmailRequest,
    OrgMemberDetailRead,
    OrgMemberUpdateRequest,
    OrgOrganizationRead,
    OrgPermissionItemRead,
    PhysicalVerificationStatus,
    ScopeType,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius_earth_km = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * (math.sin(d_lng / 2) ** 2)
    )
    return 2 * radius_earth_km * math.asin(min(1.0, math.sqrt(a)))


def geocode_address(
    query: str, country: str | None, settings: Settings
) -> list[GeocodeCandidateRead]:
    q_clean = query.strip()
    if settings.geoapify_api_key.strip():
        params: dict[str, str] = {
            "text": q_clean,
            "limit": "5",
            "lang": "pt",
            "apiKey": settings.geoapify_api_key.strip(),
        }
        if country in ("BR", "PY"):
            params["filter"] = f"countrycode:{country.lower()}"
        try:
            resp = httpx.get(
                "https://api.geoapify.com/v1/geocode/search",
                params=params,
                timeout=4.0,
            )
            if resp.status_code == 200:
                features = resp.json().get("features", [])
                parsed: list[GeocodeCandidateRead] = []
                for feat in features:
                    props = feat.get("properties", {})
                    lat = props.get("lat")
                    lon = props.get("lon")
                    if lat is None or lon is None:
                        continue
                    cc = str(props.get("country_code") or country or "BR").upper()
                    parsed.append(
                        GeocodeCandidateRead(
                            latitude=float(lat),
                            longitude=float(lon),
                            formattedAddress=str(props.get("formatted") or q_clean),
                            city=str(props.get("city") or props.get("town") or q_clean),
                            stateRegion=(
                                str(props.get("state")) if props.get("state") else None
                            ),
                            postalCode=(
                                str(props.get("postcode")) if props.get("postcode") else None
                            ),
                            countryCode="PY" if cc == "PY" else "BR",
                            source="geoapify",
                        )
                    )
                if parsed:
                    return parsed
        except httpx.HTTPError:
            pass

    q_lower = q_clean.lower()
    matches: list[GeocodeCandidateRead] = []
    for preset in SANDBOX_GEO_PRESETS:
        preset_country = str(preset["countryCode"])
        if country in ("BR", "PY") and preset_country != country:
            continue
        haystack = " ".join(
            [
                str(preset["city"]),
                str(preset["stateRegion"]),
                str(preset["formattedAddress"]),
            ]
        ).lower()
        if not q_lower or q_lower in haystack:
            matches.append(
                GeocodeCandidateRead(
                    latitude=float(preset["latitude"]),  # type: ignore[arg-type]
                    longitude=float(preset["longitude"]),  # type: ignore[arg-type]
                    formattedAddress=str(preset["formattedAddress"]),
                    city=str(preset["city"]),
                    stateRegion=str(preset["stateRegion"]),
                    postalCode=str(preset["postalCode"]),
                    countryCode=preset_country,
                    source="sandbox_geocode",
                )
            )
    if matches:
        return matches

    base = SANDBOX_GEO_PRESETS[5] if country == "PY" else SANDBOX_GEO_PRESETS[0]
    cc_out = "PY" if country == "PY" else "BR"
    return [
        GeocodeCandidateRead(
            latitude=float(base["latitude"]),  # type: ignore[arg-type]
            longitude=float(base["longitude"]),  # type: ignore[arg-type]
            formattedAddress=f"{q_clean}, {base['city']} - {base['stateRegion']}, {cc_out}",
            city=str(base["city"]),
            stateRegion=str(base["stateRegion"]),
            postalCode=str(base["postalCode"]),
            countryCode=cc_out,
            source="sandbox_geocode",
        )
    ]


def reverse_geocode_coords(lat: float, lng: float, settings: Settings) -> GeocodeCandidateRead:
    if settings.geoapify_api_key.strip():
        try:
            resp = httpx.get(
                "https://api.geoapify.com/v1/geocode/reverse",
                params={
                    "lat": str(lat),
                    "lon": str(lng),
                    "lang": "pt",
                    "apiKey": settings.geoapify_api_key.strip(),
                },
                timeout=4.0,
            )
            if resp.status_code == 200:
                features = resp.json().get("features", [])
                if features:
                    props = features[0].get("properties", {})
                    cc = str(props.get("country_code") or "BR").upper()
                    return GeocodeCandidateRead(
                        latitude=lat,
                        longitude=lng,
                        formattedAddress=str(
                            props.get("formatted") or f"Lat {lat:.5f}, Lng {lng:.5f}"
                        ),
                        city=str(props.get("city") or props.get("town") or "Local selecionado"),
                        stateRegion=str(props.get("state")) if props.get("state") else None,
                        postalCode=(
                            str(props.get("postcode")) if props.get("postcode") else None
                        ),
                        countryCode="PY" if cc == "PY" else "BR",
                        source="geoapify",
                    )
        except httpx.HTTPError:
            pass

    nearest = min(
        SANDBOX_GEO_PRESETS,
        key=lambda p: haversine_km(
            lat,
            lng,
            float(p["latitude"]),  # type: ignore[arg-type]
            float(p["longitude"]),  # type: ignore[arg-type]
        ),
    )
    return GeocodeCandidateRead(
        latitude=lat,
        longitude=lng,
        formattedAddress=(
            f"Coordenadas confirmadas ({lat:.5f}, {lng:.5f}) próximo a "
            f"{nearest['city']} - {nearest['stateRegion']}"
        ),
        city=str(nearest["city"]),
        stateRegion=str(nearest["stateRegion"]),
        postalCode=str(nearest["postalCode"]),
        countryCode=str(nearest["countryCode"]),
        source="sandbox_geocode",
    )


class OrgHierarchyRepository:
    """Orquestra RBAC customizável, organograma, localização de filiais e verificação física."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _write_audit(
        self,
        *,
        actor_user_id: str | None,
        organization_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        self.conn.execute(
            """
            INSERT INTO audit_logs (
                id, actor_user_id, organization_id, action,
                resource_type, resource_id, metadata_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                actor_user_id,
                organization_id,
                action,
                resource_type,
                resource_id,
                json.dumps(metadata, ensure_ascii=False) if metadata else None,
                _utc_now(),
            ),
        )

    def _require_org(self, organization_id: str) -> tuple[Any, ...]:
        row = self.conn.execute(
            """
            SELECT id, name, slug, org_type, country_code, verification_status, commercial_address,
                   state_code, city, legal_name, tax_id, responsible_name,
                   commercial_whatsapp, commercial_phone, commercial_email,
                   trade_description, opening_hours_json, logo_url, banner_url
            FROM organizations WHERE id = ?
            """,
            (organization_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Organização não encontrada.")
        return tuple(row)

    def _is_platform_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def ensure_org_seeded(self, organization_id: str) -> None:
        self._require_org(organization_id)
        existing_roles = self.conn.execute(
            "SELECT id, code FROM org_custom_roles WHERE organization_id = ?",
            (organization_id,),
        ).fetchall()
        role_code_to_id = {str(r[1]): str(r[0]) for r in existing_roles}
        unlinked_members = self.conn.execute(
            """
            SELECT m.id, m.role_id, m.branch_id
            FROM memberships m
            WHERE m.organization_id = ?
              AND NOT EXISTS (
                SELECT 1 FROM org_member_roles omr WHERE omr.membership_id = m.id
              )
            """,
            (organization_id,),
        ).fetchall()
        unscoped_members = self.conn.execute(
            """
            SELECT m.id, m.branch_id
            FROM memberships m
            WHERE m.organization_id = ?
              AND NOT EXISTS (
                SELECT 1 FROM member_scopes ms WHERE ms.membership_id = m.id
              )
            """,
            (organization_id,),
        ).fetchall()

        missing_system = [r for r in DEFAULT_ORG_ROLES if r["code"] not in role_code_to_id]
        existing_seller_perms = self.conn.execute(
            """
            SELECT COUNT(*) FROM org_role_permissions op
            JOIN org_custom_roles r ON r.id = op.role_id
            WHERE r.organization_id = ? AND op.permission_key IN ('sellers.view', 'sellers.manage')
            """,
            (organization_id,),
        ).fetchone()
        needs_seller_perm_backfill = bool(role_code_to_id) and (
            existing_seller_perms is None or int(existing_seller_perms[0]) == 0
        )
        if (
            not missing_system
            and not unlinked_members
            and not unscoped_members
            and not needs_seller_perm_backfill
        ):
            return

        now = _utc_now()

        def _seed() -> None:
            for spec in missing_system:
                role_id = str(uuid4())
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO org_custom_roles (
                        id, organization_id, code, name, description,
                        is_system, is_active, rank_level, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
                    """,
                    (
                        role_id,
                        organization_id,
                        spec["code"],
                        spec["name"],
                        spec["description"],
                        spec["rank_level"],
                        now,
                        now,
                    ),
                )
                row = self.conn.execute(
                    "SELECT id FROM org_custom_roles WHERE organization_id = ? AND code = ?",
                    (organization_id, spec["code"]),
                ).fetchone()
                resolved_id = str(row[0]) if row else role_id
                role_code_to_id[spec["code"]] = resolved_id
                for perm_key in spec["permissions"]:
                    self.conn.execute(
                        """
                        INSERT OR IGNORE INTO org_role_permissions (role_id, permission_key)
                        VALUES (?, ?)
                        """,
                        (resolved_id, perm_key),
                    )
            if needs_seller_perm_backfill:
                for spec in DEFAULT_ORG_ROLES:
                    existing_role_id = role_code_to_id.get(spec["code"])
                    if not existing_role_id:
                        continue
                    for perm_key in spec["permissions"]:
                        if perm_key in ("sellers.view", "sellers.manage"):
                            self.conn.execute(
                                """
                                INSERT OR IGNORE INTO org_role_permissions (role_id, permission_key)
                                VALUES (?, ?)
                                """,
                                (existing_role_id, perm_key),
                            )

            legacy_to_code = {
                "owner": "owner",
                "manager": "manager",
                "member": "seller",
                "staff": "seller",
            }
            for mem_row in unlinked_members:
                mem_id = str(mem_row[0])
                legacy_code = str(mem_row[1])
                target_code = legacy_to_code.get(legacy_code, "seller")
                target_role_id = role_code_to_id.get(target_code)
                if target_role_id:
                    self.conn.execute(
                        """
                        INSERT OR IGNORE INTO org_member_roles (membership_id, org_role_id)
                        VALUES (?, ?)
                        """,
                        (mem_id, target_role_id),
                    )

            for mem_row in unscoped_members:
                mem_id = str(mem_row[0])
                branch_id = str(mem_row[1]) if mem_row[1] is not None else None
                self.conn.execute(
                    """
                    INSERT INTO member_scopes (
                        id, membership_id, organization_id, scope_type, branch_id, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        mem_id,
                        organization_id,
                        "branch" if branch_id else "organization",
                        branch_id,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _member_effective_permissions(self, membership_id: str) -> tuple[list[str], bool]:
        rows = self.conn.execute(
            """
            SELECT r.code, p.permission_key
            FROM org_member_roles mr
            JOIN org_custom_roles r ON r.id = mr.org_role_id AND r.is_active = 1
            LEFT JOIN org_role_permissions p ON p.role_id = r.id
            WHERE mr.membership_id = ?
            """,
            (membership_id,),
        ).fetchall()
        is_owner = any(str(r[0]) == "owner" for r in rows)
        perms = sorted({str(r[1]) for r in rows if r[1] is not None})
        return perms, is_owner

    def _require_actor(
        self,
        organization_id: str,
        user_id: str,
        required_permission: str | None = None,
    ) -> tuple[str, set[str], bool]:
        self.ensure_org_seeded(organization_id)
        mem = self.conn.execute(
            """
            SELECT id FROM memberships
            WHERE organization_id = ? AND user_id = ? AND status = 'active'
            LIMIT 1
            """,
            (organization_id, user_id),
        ).fetchone()
        if mem is None:
            raise PermissionDeniedError("Usuário sem vínculo ativo com esta organização.")
        membership_id = str(mem[0])
        perms, is_owner = self._member_effective_permissions(membership_id)
        perm_set = set(perms)
        if required_permission and not is_owner and required_permission not in perm_set:
            raise PermissionDeniedError(
                f"Permissão organizacional obrigatória ausente: {required_permission}."
            )
        return membership_id, perm_set, is_owner

    def _assert_no_privilege_escalation(
        self,
        *,
        actor_is_owner: bool,
        actor_permissions: set[str],
        requested_permissions: set[str],
    ) -> None:
        if actor_is_owner:
            return
        disallowed = sorted(requested_permissions - actor_permissions)
        if disallowed:
            raise PermissionDeniedError(
                "privilege_escalation_blocked: não é permitido conceder permissões "
                f"acima do próprio escopo ({', '.join(disallowed)})."
            )

    def _count_other_active_owners(self, organization_id: str, exclude_membership_id: str) -> int:
        row = self.conn.execute(
            """
            SELECT COUNT(DISTINCT m.id)
            FROM memberships m
            JOIN org_member_roles mr ON mr.membership_id = m.id
            JOIN org_custom_roles r ON r.id = mr.org_role_id
            WHERE m.organization_id = ?
              AND m.status = 'active'
              AND m.id != ?
              AND r.code = 'owner'
              AND r.is_active = 1
            """,
            (organization_id, exclude_membership_id),
        ).fetchone()
        return int(row[0]) if row else 0

    def _membership_is_owner(self, membership_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM org_member_roles mr
            JOIN org_custom_roles r ON r.id = mr.org_role_id
            WHERE mr.membership_id = ? AND r.code = 'owner' AND r.is_active = 1
            LIMIT 1
            """,
            (membership_id,),
        ).fetchone()
        return row is not None

    def _assert_valid_hierarchy_link(
        self, organization_id: str, subordinate_id: str, supervisor_id: str | None
    ) -> None:
        sub = self.conn.execute(
            "SELECT organization_id, status FROM memberships WHERE id = ?",
            (subordinate_id,),
        ).fetchone()
        if sub is None:
            raise ResourceNotFoundError("Membro subordinado não encontrado.")
        if str(sub[0]) != organization_id:
            raise PermissionDeniedError("Membro subordinado pertence a outra organização.")
        if str(sub[1]) != "active":
            raise BusinessRuleError("Membro subordinado precisa estar ativo.")

        if supervisor_id is None:
            return
        if subordinate_id == supervisor_id:
            raise BusinessRuleError(
                "hierarchy_self_reference: membro não pode ser superior de si mesmo."
            )

        sup = self.conn.execute(
            "SELECT organization_id, status FROM memberships WHERE id = ?",
            (supervisor_id,),
        ).fetchone()
        if sup is None:
            raise ResourceNotFoundError("Superior hierárquico não encontrado.")
        if str(sup[0]) != organization_id:
            raise PermissionDeniedError("Superior hierárquico pertence a outra organização.")
        if str(sup[1]) != "active":
            raise BusinessRuleError("Superior hierárquico precisa estar ativo.")

        link_rows = self.conn.execute(
            """
            SELECT subordinate_membership_id, supervisor_membership_id
            FROM hierarchy_links WHERE organization_id = ?
            """,
            (organization_id,),
        ).fetchall()
        parent_by_sub = {str(r[0]): str(r[1]) for r in link_rows}
        cursor: str | None = supervisor_id
        visited: set[str] = set()
        while cursor is not None:
            if cursor == subordinate_id:
                raise BusinessRuleError(
                    "hierarchy_cycle_detected: vínculo formaria um ciclo no organograma."
                )
            if cursor in visited:
                break
            visited.add(cursor)
            cursor = parent_by_sub.get(cursor)

    def _validate_permission_keys(self, keys: list[str]) -> list[str]:
        allowed = set(ALL_ORG_PERMISSION_KEYS)
        cleaned = sorted({k.strip() for k in keys if k.strip()})
        invalid = [k for k in cleaned if k not in allowed]
        if invalid:
            raise BusinessRuleError(f"Permissões inválidas: {', '.join(invalid)}")
        if not cleaned:
            raise BusinessRuleError("Selecione ao menos uma permissão válida.")
        return cleaned

    def _validate_org_roles(
        self, organization_id: str, role_ids: list[str]
    ) -> list[tuple[str, str]]:
        if not role_ids:
            raise BusinessRuleError("Atribua ao menos um cargo ao membro.")
        placeholders = ",".join("?" for _ in role_ids)
        rows = self.conn.execute(
            f"""
            SELECT id, code FROM org_custom_roles
            WHERE organization_id = ? AND is_active = 1 AND id IN ({placeholders})
            """,
            (organization_id, *role_ids),
        ).fetchall()
        if len(rows) != len(set(role_ids)):
            raise PermissionDeniedError(
                "Um ou mais cargos não pertencem a esta organização ou estão inativos."
            )
        return [(str(r[0]), str(r[1])) for r in rows]

    def _validate_org_branches(self, organization_id: str, branch_ids: list[str]) -> list[str]:
        unique_ids = list(dict.fromkeys(b.strip() for b in branch_ids if b.strip()))
        if not unique_ids:
            return []
        placeholders = ",".join("?" for _ in unique_ids)
        rows = self.conn.execute(
            f"SELECT id FROM branches WHERE organization_id = ? AND id IN ({placeholders})",
            (organization_id, *unique_ids),
        ).fetchall()
        if len(rows) != len(unique_ids):
            raise PermissionDeniedError("Filial informada não pertence a esta organização.")
        return unique_ids

    def _permissions_for_roles(self, role_ids: list[str]) -> set[str]:
        if not role_ids:
            return set()
        placeholders = ",".join("?" for _ in role_ids)
        rows = self.conn.execute(
            f"SELECT DISTINCT permission_key FROM org_role_permissions "
            f"WHERE role_id IN ({placeholders})",
            tuple(role_ids),
        ).fetchall()
        return {str(r[0]) for r in rows}

    def get_overview(self, organization_id: str, user_id: str) -> OrgHierarchyOverviewResponse:
        actor_membership_id, actor_perms, _ = self._require_actor(organization_id, user_id)
        org_row = self._require_org(organization_id)
        org_hours = None
        if len(org_row) > 16 and org_row[16]:
            try:
                parsed = json.loads(str(org_row[16]))
                if isinstance(parsed, dict):
                    org_hours = parsed
            except json.JSONDecodeError:
                org_hours = None

        org_read = OrgOrganizationRead(
            id=str(org_row[0]),
            name=str(org_row[1]),
            slug=str(org_row[2]),
            orgType=str(org_row[3]),
            countryCode=str(org_row[4]),
            verificationStatus=str(org_row[5]),
            commercialAddress=str(org_row[6]) if org_row[6] is not None else None,
            stateCode=str(org_row[7]) if len(org_row) > 7 and org_row[7] else None,
            city=str(org_row[8]) if len(org_row) > 8 and org_row[8] else None,
            legalName=str(org_row[9]) if len(org_row) > 9 and org_row[9] else None,
            taxId=str(org_row[10]) if len(org_row) > 10 and org_row[10] else None,
            responsibleName=str(org_row[11]) if len(org_row) > 11 and org_row[11] else None,
            commercialWhatsapp=str(org_row[12]) if len(org_row) > 12 and org_row[12] else None,
            commercialPhone=str(org_row[13]) if len(org_row) > 13 and org_row[13] else None,
            commercialEmail=str(org_row[14]) if len(org_row) > 14 and org_row[14] else None,
            tradeDescription=str(org_row[15]) if len(org_row) > 15 and org_row[15] else None,
            openingHours=org_hours,
            logoUrl=str(org_row[17]) if len(org_row) > 17 and org_row[17] else None,
            bannerUrl=str(org_row[18]) if len(org_row) > 18 and org_row[18] else None,
        )

        role_rows = self.conn.execute(
            """
            SELECT id, organization_id, code, name, description,
                   is_system, is_active, rank_level, created_at, updated_at
            FROM org_custom_roles
            WHERE organization_id = ?
            ORDER BY rank_level DESC, name ASC
            """,
            (organization_id,),
        ).fetchall()
        perm_rows = self.conn.execute(
            """
            SELECT p.role_id, p.permission_key
            FROM org_role_permissions p
            JOIN org_custom_roles r ON r.id = p.role_id
            WHERE r.organization_id = ?
            """,
            (organization_id,),
        ).fetchall()
        perms_by_role: dict[str, list[str]] = {}
        for pr in perm_rows:
            perms_by_role.setdefault(str(pr[0]), []).append(str(pr[1]))

        roles = [
            OrgCustomRoleRead(
                id=str(r[0]),
                organizationId=str(r[1]),
                code=str(r[2]),
                name=str(r[3]),
                description=str(r[4]),
                isSystem=bool(r[5]),
                isActive=bool(r[6]),
                rankLevel=int(r[7]),
                permissions=sorted(perms_by_role.get(str(r[0]), [])),
                createdAt=str(r[8]),
                updatedAt=str(r[9]),
            )
            for r in role_rows
        ]
        role_name_by_id = {role.id: role.name for role in roles}

        member_rows = self.conn.execute(
            """
            SELECT m.id, m.user_id, u.name, u.email, m.status, m.role_id, m.created_at, m.updated_at
            FROM memberships m
            JOIN user u ON u.id = m.user_id
            WHERE m.organization_id = ?
            ORDER BY CASE m.status WHEN 'active' THEN 0 ELSE 1 END, u.name ASC
            """,
            (organization_id,),
        ).fetchall()
        link_rows = self.conn.execute(
            """
            SELECT subordinate_membership_id, supervisor_membership_id
            FROM hierarchy_links WHERE organization_id = ?
            """,
            (organization_id,),
        ).fetchall()
        supervisor_by_mem = {str(r[0]): str(r[1]) for r in link_rows}
        scope_rows = self.conn.execute(
            """
            SELECT membership_id, scope_type, branch_id
            FROM member_scopes WHERE organization_id = ?
            """,
            (organization_id,),
        ).fetchall()
        scopes_by_mem: dict[str, list[tuple[str, str | None]]] = {}
        for sr in scope_rows:
            scopes_by_mem.setdefault(str(sr[0]), []).append(
                (str(sr[1]), str(sr[2]) if sr[2] is not None else None)
            )
        mr_rows = self.conn.execute(
            """
            SELECT mr.membership_id, mr.org_role_id
            FROM org_member_roles mr
            JOIN memberships m ON m.id = mr.membership_id
            WHERE m.organization_id = ?
            """,
            (organization_id,),
        ).fetchall()
        roles_by_mem: dict[str, list[str]] = {}
        for mr in mr_rows:
            roles_by_mem.setdefault(str(mr[0]), []).append(str(mr[1]))

        members: list[OrgMemberDetailRead] = []
        for mr_row in member_rows:
            mem_id = str(mr_row[0])
            assigned_role_ids = roles_by_mem.get(mem_id, [])
            mem_scopes = scopes_by_mem.get(mem_id, [])
            branch_ids = [b for st, b in mem_scopes if st == "branch" and b is not None]
            scope_type: ScopeType = "branch" if branch_ids else "organization"
            eff_perms, _ = self._member_effective_permissions(mem_id)
            members.append(
                OrgMemberDetailRead(
                    membershipId=mem_id,
                    userId=str(mr_row[1]),
                    userName=str(mr_row[2]),
                    userEmail=str(mr_row[3]),
                    status=str(mr_row[4]),
                    legacyRoleId=str(mr_row[5]),
                    orgRoleIds=assigned_role_ids,
                    orgRoleNames=[role_name_by_id.get(rid, rid) for rid in assigned_role_ids],
                    scopeType=scope_type,
                    branchIds=branch_ids,
                    supervisorMembershipId=supervisor_by_mem.get(mem_id),
                    effectivePermissions=eff_perms,
                    createdAt=str(mr_row[6]),
                    updatedAt=str(mr_row[7]),
                )
            )

        branches = self.list_org_branches_with_location(organization_id)
        audit_logs = self.list_org_audit_logs(organization_id, user_id, require_perm=False)

        return OrgHierarchyOverviewResponse(
            organization=org_read,
            actorMembershipId=actor_membership_id,
            actorPermissions=sorted(actor_perms),
            permissionCatalog=[OrgPermissionItemRead(**item) for item in ORG_PERMISSION_CATALOG],
            roles=roles,
            members=members,
            branches=branches,
            auditLogs=audit_logs,
        )

    def create_role(
        self, organization_id: str, actor_user_id: str, payload: OrgCustomRoleCreateRequest
    ) -> OrgCustomRoleRead:
        _, actor_perms, actor_is_owner = self._require_actor(
            organization_id, actor_user_id, "org.manage_roles"
        )
        cleaned_perms = self._validate_permission_keys(payload.permissions)
        self._assert_no_privilege_escalation(
            actor_is_owner=actor_is_owner,
            actor_permissions=actor_perms,
            requested_permissions=set(cleaned_perms),
        )
        dup = self.conn.execute(
            "SELECT 1 FROM org_custom_roles WHERE organization_id = ? AND code = ?",
            (organization_id, payload.code),
        ).fetchone()
        if dup is not None:
            raise BusinessRuleError("Já existe um cargo com este código nesta organização.")

        role_id = str(uuid4())
        now = _utc_now()

        def _create() -> None:
            self.conn.execute(
                """
                INSERT INTO org_custom_roles (
                    id, organization_id, code, name, description,
                    is_system, is_active, rank_level, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?)
                """,
                (
                    role_id,
                    organization_id,
                    payload.code,
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.rank_level,
                    now,
                    now,
                ),
            )
            for perm_key in cleaned_perms:
                self.conn.execute(
                    "INSERT INTO org_role_permissions (role_id, permission_key) VALUES (?, ?)",
                    (role_id, perm_key),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_role_created",
                resource_type="org_custom_role",
                resource_id=role_id,
                metadata={"code": payload.code, "permissions": cleaned_perms},
            )
            self.conn.commit()

        run_with_lock_retry(_create)
        return self._get_role_by_id(organization_id, role_id)

    def update_role(
        self,
        organization_id: str,
        role_id: str,
        actor_user_id: str,
        payload: OrgCustomRoleUpdateRequest,
    ) -> OrgCustomRoleRead:
        _, actor_perms, actor_is_owner = self._require_actor(
            organization_id, actor_user_id, "org.manage_roles"
        )
        role_row = self.conn.execute(
            """
            SELECT id, code, name, description, is_system, is_active, rank_level
            FROM org_custom_roles WHERE id = ? AND organization_id = ?
            """,
            (role_id, organization_id),
        ).fetchone()
        if role_row is None:
            raise ResourceNotFoundError("Cargo organizacional não encontrado.")
        if bool(role_row[4]) and payload.is_active is False and str(role_row[1]) == "owner":
            raise BusinessRuleError("Cargo de sistema 'owner' não pode ser desativado.")

        new_perms: list[str] | None = None
        if payload.permissions is not None:
            new_perms = self._validate_permission_keys(payload.permissions)
            self._assert_no_privilege_escalation(
                actor_is_owner=actor_is_owner,
                actor_permissions=actor_perms,
                requested_permissions=set(new_perms),
            )

        now = _utc_now()

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE org_custom_roles
                SET name = ?, description = ?, is_active = ?, rank_level = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.name.strip() if payload.name is not None else str(role_row[2]),
                    (
                        payload.description.strip()
                        if payload.description is not None
                        else str(role_row[3])
                    ),
                    int(payload.is_active) if payload.is_active is not None else int(role_row[5]),
                    payload.rank_level if payload.rank_level is not None else int(role_row[6]),
                    now,
                    role_id,
                ),
            )
            if new_perms is not None:
                self.conn.execute("DELETE FROM org_role_permissions WHERE role_id = ?", (role_id,))
                for pk in new_perms:
                    self.conn.execute(
                        "INSERT INTO org_role_permissions (role_id, permission_key) VALUES (?, ?)",
                        (role_id, pk),
                    )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_role_updated",
                resource_type="org_custom_role",
                resource_id=role_id,
                metadata={"code": str(role_row[1]), "permissions": new_perms},
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        return self._get_role_by_id(organization_id, role_id)

    def deactivate_role(
        self, organization_id: str, role_id: str, actor_user_id: str
    ) -> OrgCustomRoleRead:
        _, _, _ = self._require_actor(organization_id, actor_user_id, "org.manage_roles")
        role_row = self.conn.execute(
            "SELECT id, code, is_system FROM org_custom_roles WHERE id = ? AND organization_id = ?",
            (role_id, organization_id),
        ).fetchone()
        if role_row is None:
            raise ResourceNotFoundError("Cargo organizacional não encontrado.")
        if bool(role_row[2]):
            raise BusinessRuleError("Cargos padrão do sistema não podem ser desativados.")
        now = _utc_now()

        def _deact() -> None:
            self.conn.execute(
                "UPDATE org_custom_roles SET is_active = 0, updated_at = ? WHERE id = ?",
                (now, role_id),
            )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_role_deactivated",
                resource_type="org_custom_role",
                resource_id=role_id,
                metadata={"code": str(role_row[1])},
            )
            self.conn.commit()

        run_with_lock_retry(_deact)
        return self._get_role_by_id(organization_id, role_id)

    def _get_role_by_id(self, organization_id: str, role_id: str) -> OrgCustomRoleRead:
        r = self.conn.execute(
            """
            SELECT id, organization_id, code, name, description,
                   is_system, is_active, rank_level, created_at, updated_at
            FROM org_custom_roles WHERE id = ? AND organization_id = ?
            """,
            (role_id, organization_id),
        ).fetchone()
        if r is None:
            raise ResourceNotFoundError("Cargo organizacional não encontrado.")
        perms = [
            str(pr[0])
            for pr in self.conn.execute(
                "SELECT permission_key FROM org_role_permissions WHERE role_id = ? ORDER BY 1",
                (role_id,),
            ).fetchall()
        ]
        return OrgCustomRoleRead(
            id=str(r[0]),
            organizationId=str(r[1]),
            code=str(r[2]),
            name=str(r[3]),
            description=str(r[4]),
            isSystem=bool(r[5]),
            isActive=bool(r[6]),
            rankLevel=int(r[7]),
            permissions=perms,
            createdAt=str(r[8]),
            updatedAt=str(r[9]),
        )

    def preview_effective_permissions(
        self,
        organization_id: str,
        actor_user_id: str,
        payload: EffectivePermissionsPreviewRequest,
    ) -> EffectivePermissionsPreviewResponse:
        _, actor_perms, actor_is_owner = self._require_actor(organization_id, actor_user_id)
        validated_roles = self._validate_org_roles(organization_id, payload.role_ids)
        role_ids = [r[0] for r in validated_roles]
        perms = sorted(self._permissions_for_roles(role_ids))
        branch_ids = (
            self._validate_org_branches(organization_id, payload.branch_ids)
            if payload.scope_type == "branch"
            else []
        )
        blocked = [] if actor_is_owner else sorted(set(perms) - actor_perms)
        return EffectivePermissionsPreviewResponse(
            permissions=perms,
            scopeType=payload.scope_type,
            branchIds=branch_ids,
            escalationBlocked=len(blocked) > 0,
            blockedPermissions=blocked,
        )

    def add_member_by_email(
        self, organization_id: str, actor_user_id: str, payload: OrgMemberAddByEmailRequest
    ) -> OrgMemberDetailRead:
        _, actor_perms, actor_is_owner = self._require_actor(
            organization_id, actor_user_id, "org.manage_members"
        )
        validated_roles = self._validate_org_roles(organization_id, payload.org_role_ids)
        role_ids = [r[0] for r in validated_roles]
        role_codes = {r[1] for r in validated_roles}
        requested_perms = self._permissions_for_roles(role_ids)
        self._assert_no_privilege_escalation(
            actor_is_owner=actor_is_owner,
            actor_permissions=actor_perms,
            requested_permissions=requested_perms,
        )

        branch_ids = (
            self._validate_org_branches(organization_id, payload.branch_ids)
            if payload.scope_type == "branch"
            else []
        )
        if payload.scope_type == "branch" and not branch_ids:
            raise BusinessRuleError("Selecione ao menos uma filial para o escopo por filial.")

        user_row = self.conn.execute(
            "SELECT id FROM user WHERE lower(email) = lower(?) LIMIT 1",
            (payload.email.strip(),),
        ).fetchone()
        if user_row is None:
            raise ResourceNotFoundError("Usuário não encontrado com este e-mail.")
        target_user_id = str(user_row[0])

        existing = self.conn.execute(
            "SELECT id, status FROM memberships WHERE organization_id = ? AND user_id = ?",
            (organization_id, target_user_id),
        ).fetchone()
        if existing is not None and str(existing[1]) == "active":
            raise BusinessRuleError("Usuário já é membro ativo desta organização.")

        legacy_role = (
            "owner"
            if "owner" in role_codes
            else ("manager" if "manager" in role_codes or "admin" in role_codes else "member")
        )
        membership_id = str(existing[0]) if existing is not None else str(uuid4())
        if payload.supervisor_membership_id:
            if payload.supervisor_membership_id == membership_id:
                raise BusinessRuleError("Membro não pode ser superior de si mesmo.")
            sup = self.conn.execute(
                "SELECT organization_id, status FROM memberships WHERE id = ?",
                (payload.supervisor_membership_id,),
            ).fetchone()
            if sup is None:
                raise ResourceNotFoundError("Superior hierárquico não encontrado.")
            if str(sup[0]) != organization_id:
                raise PermissionDeniedError("Superior pertence a outra organização.")
            if str(sup[1]) != "active":
                raise BusinessRuleError("Superior precisa estar ativo.")

        now = _utc_now()

        def _save() -> None:
            if existing is not None:
                self.conn.execute(
                    """
                    UPDATE memberships
                    SET role_id = ?, branch_id = ?, status = 'active', updated_at = ?
                    WHERE id = ?
                    """,
                    (legacy_role, branch_ids[0] if branch_ids else None, now, membership_id),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO memberships (
                        id, organization_id, user_id, role_id, branch_id,
                        status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
                    """,
                    (
                        membership_id,
                        organization_id,
                        target_user_id,
                        legacy_role,
                        branch_ids[0] if branch_ids else None,
                        now,
                        now,
                    ),
                )
            self.conn.execute(
                "DELETE FROM org_member_roles WHERE membership_id = ?", (membership_id,)
            )
            for rid in role_ids:
                self.conn.execute(
                    "INSERT INTO org_member_roles (membership_id, org_role_id) VALUES (?, ?)",
                    (membership_id, rid),
                )
            self.conn.execute("DELETE FROM member_scopes WHERE membership_id = ?", (membership_id,))
            if payload.scope_type == "branch":
                for bid in branch_ids:
                    self.conn.execute(
                        """
                        INSERT INTO member_scopes (
                            id, membership_id, organization_id, scope_type, branch_id, created_at
                        ) VALUES (?, ?, ?, 'branch', ?, ?)
                        """,
                        (str(uuid4()), membership_id, organization_id, bid, now),
                    )
            else:
                self.conn.execute(
                    """
                    INSERT INTO member_scopes (
                        id, membership_id, organization_id, scope_type, branch_id, created_at
                    ) VALUES (?, ?, ?, 'organization', NULL, ?)
                    """,
                    (str(uuid4()), membership_id, organization_id, now),
                )
            self.conn.execute(
                "DELETE FROM hierarchy_links WHERE subordinate_membership_id = ?",
                (membership_id,),
            )
            if payload.supervisor_membership_id:
                self.conn.execute(
                    """
                    INSERT INTO hierarchy_links (
                        id, organization_id, subordinate_membership_id,
                        supervisor_membership_id, created_by_user_id, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        organization_id,
                        membership_id,
                        payload.supervisor_membership_id,
                        actor_user_id,
                        now,
                        now,
                    ),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_member_added",
                resource_type="membership",
                resource_id=membership_id,
                metadata={
                    "targetUserId": target_user_id,
                    "roleIds": role_ids,
                    "scopeType": payload.scope_type,
                    "branchIds": branch_ids,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return self._get_member_detail(organization_id, membership_id)

    def update_member(
        self,
        organization_id: str,
        membership_id: str,
        actor_user_id: str,
        payload: OrgMemberUpdateRequest,
    ) -> OrgMemberDetailRead:
        _, actor_perms, actor_is_owner = self._require_actor(
            organization_id, actor_user_id, "org.manage_members"
        )
        mem_row = self.conn.execute(
            "SELECT id, organization_id, status FROM memberships WHERE id = ?",
            (membership_id,),
        ).fetchone()
        if mem_row is None:
            raise ResourceNotFoundError("Membro não encontrado.")
        if str(mem_row[1]) != organization_id:
            raise PermissionDeniedError("Membro pertence a outra organização.")

        currently_owner = self._membership_is_owner(membership_id)
        validated_roles: list[tuple[str, str]] | None = None
        if payload.org_role_ids is not None:
            validated_roles = self._validate_org_roles(organization_id, payload.org_role_ids)
            req_perms = self._permissions_for_roles([r[0] for r in validated_roles])
            self._assert_no_privilege_escalation(
                actor_is_owner=actor_is_owner,
                actor_permissions=actor_perms,
                requested_permissions=req_perms,
            )

        next_status = payload.status if payload.status is not None else str(mem_row[2])
        will_keep_owner = (
            currently_owner
            if validated_roles is None
            else any(code == "owner" for _, code in validated_roles)
        )
        if currently_owner and (not will_keep_owner or next_status != "active"):
            other_owners = self._count_other_active_owners(organization_id, membership_id)
            if other_owners < 1:
                raise BusinessRuleError(
                    "last_owner_protected: não é permitido remover ou desativar o "
                    "último proprietário ativo da organização."
                )

        if payload.clear_supervisor:
            pass
        elif payload.supervisor_membership_id is not None:
            self._assert_valid_hierarchy_link(
                organization_id, membership_id, payload.supervisor_membership_id
            )

        branch_ids: list[str] | None = None
        if payload.scope_type == "branch":
            branch_ids = self._validate_org_branches(organization_id, payload.branch_ids or [])
            if not branch_ids:
                raise BusinessRuleError("Selecione ao menos uma filial para o escopo por filial.")
        elif payload.scope_type == "organization":
            branch_ids = []

        now = _utc_now()

        def _update() -> None:
            if payload.status is not None:
                self.conn.execute(
                    "UPDATE memberships SET status = ?, updated_at = ? WHERE id = ?",
                    (payload.status, now, membership_id),
                )
            if validated_roles is not None:
                role_codes = {code for _, code in validated_roles}
                legacy = (
                    "owner"
                    if "owner" in role_codes
                    else (
                        "manager" if "manager" in role_codes or "admin" in role_codes else "member"
                    )
                )
                self.conn.execute(
                    "UPDATE memberships SET role_id = ?, updated_at = ? WHERE id = ?",
                    (legacy, now, membership_id),
                )
                self.conn.execute(
                    "DELETE FROM org_member_roles WHERE membership_id = ?", (membership_id,)
                )
                for rid, _ in validated_roles:
                    self.conn.execute(
                        "INSERT INTO org_member_roles (membership_id, org_role_id) VALUES (?, ?)",
                        (membership_id, rid),
                    )
            if payload.scope_type is not None:
                self.conn.execute(
                    "DELETE FROM member_scopes WHERE membership_id = ?", (membership_id,)
                )
                if payload.scope_type == "branch" and branch_ids:
                    for bid in branch_ids:
                        self.conn.execute(
                            """
                            INSERT INTO member_scopes (
                                id, membership_id, organization_id,
                                scope_type, branch_id, created_at
                            ) VALUES (?, ?, ?, 'branch', ?, ?)
                            """,
                            (str(uuid4()), membership_id, organization_id, bid, now),
                        )
                else:
                    self.conn.execute(
                        """
                        INSERT INTO member_scopes (
                            id, membership_id, organization_id, scope_type, branch_id, created_at
                        ) VALUES (?, ?, ?, 'organization', NULL, ?)
                        """,
                        (str(uuid4()), membership_id, organization_id, now),
                    )
            if payload.clear_supervisor:
                self.conn.execute(
                    "DELETE FROM hierarchy_links WHERE subordinate_membership_id = ?",
                    (membership_id,),
                )
            elif payload.supervisor_membership_id is not None:
                self.conn.execute(
                    "DELETE FROM hierarchy_links WHERE subordinate_membership_id = ?",
                    (membership_id,),
                )
                self.conn.execute(
                    """
                    INSERT INTO hierarchy_links (
                        id, organization_id, subordinate_membership_id,
                        supervisor_membership_id, created_by_user_id, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        organization_id,
                        membership_id,
                        payload.supervisor_membership_id,
                        actor_user_id,
                        now,
                        now,
                    ),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_member_updated",
                resource_type="membership",
                resource_id=membership_id,
                metadata={
                    "roleIds": [r[0] for r in validated_roles] if validated_roles else None,
                    "scopeType": payload.scope_type,
                    "status": payload.status,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        return self._get_member_detail(organization_id, membership_id)

    def revoke_member(
        self, organization_id: str, membership_id: str, actor_user_id: str
    ) -> OrgMemberDetailRead:
        _, _, _ = self._require_actor(organization_id, actor_user_id, "org.manage_members")
        mem_row = self.conn.execute(
            "SELECT id, organization_id FROM memberships WHERE id = ?",
            (membership_id,),
        ).fetchone()
        if mem_row is None:
            raise ResourceNotFoundError("Membro não encontrado.")
        if str(mem_row[1]) != organization_id:
            raise PermissionDeniedError("Membro pertence a outra organização.")

        if self._membership_is_owner(membership_id):
            if self._count_other_active_owners(organization_id, membership_id) < 1:
                raise BusinessRuleError(
                    "last_owner_protected: o último proprietário ativo não pode ser revogado."
                )

        now = _utc_now()
        upper_row = self.conn.execute(
            "SELECT supervisor_membership_id FROM hierarchy_links "
            "WHERE subordinate_membership_id = ?",
            (membership_id,),
        ).fetchone()
        upper_supervisor_id = str(upper_row[0]) if upper_row else None

        def _revoke() -> None:
            self.conn.execute(
                "UPDATE memberships SET status = 'revoked', updated_at = ? WHERE id = ?",
                (now, membership_id),
            )
            self.conn.execute(
                "DELETE FROM hierarchy_links WHERE subordinate_membership_id = ?",
                (membership_id,),
            )
            if upper_supervisor_id:
                self.conn.execute(
                    """
                    UPDATE hierarchy_links
                    SET supervisor_membership_id = ?, updated_at = ?
                    WHERE supervisor_membership_id = ?
                    """,
                    (upper_supervisor_id, now, membership_id),
                )
            else:
                self.conn.execute(
                    "DELETE FROM hierarchy_links WHERE supervisor_membership_id = ?",
                    (membership_id,),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_member_revoked",
                resource_type="membership",
                resource_id=membership_id,
                metadata={"reassignedSupervisorId": upper_supervisor_id},
            )
            self.conn.commit()

        run_with_lock_retry(_revoke)
        return self._get_member_detail(organization_id, membership_id)

    def set_hierarchy_link(
        self, organization_id: str, actor_user_id: str, payload: HierarchyLinkUpdateRequest
    ) -> OrgMemberDetailRead:
        _, _, _ = self._require_actor(organization_id, actor_user_id, "org.manage_hierarchy")
        self._assert_valid_hierarchy_link(
            organization_id,
            payload.subordinate_membership_id,
            payload.supervisor_membership_id,
        )
        now = _utc_now()

        def _link() -> None:
            self.conn.execute(
                "DELETE FROM hierarchy_links WHERE subordinate_membership_id = ?",
                (payload.subordinate_membership_id,),
            )
            if payload.supervisor_membership_id is not None:
                self.conn.execute(
                    """
                    INSERT INTO hierarchy_links (
                        id, organization_id, subordinate_membership_id,
                        supervisor_membership_id, created_by_user_id, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        organization_id,
                        payload.subordinate_membership_id,
                        payload.supervisor_membership_id,
                        actor_user_id,
                        now,
                        now,
                    ),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="org_hierarchy_link_updated",
                resource_type="hierarchy_link",
                resource_id=payload.subordinate_membership_id,
                metadata={"supervisorMembershipId": payload.supervisor_membership_id},
            )
            self.conn.commit()

        run_with_lock_retry(_link)
        return self._get_member_detail(organization_id, payload.subordinate_membership_id)

    def _get_member_detail(self, organization_id: str, membership_id: str) -> OrgMemberDetailRead:
        overview = self.conn.execute(
            """
            SELECT m.id, m.user_id, u.name, u.email, m.status, m.role_id, m.created_at, m.updated_at
            FROM memberships m
            JOIN user u ON u.id = m.user_id
            WHERE m.id = ? AND m.organization_id = ?
            """,
            (membership_id, organization_id),
        ).fetchone()
        if overview is None:
            raise ResourceNotFoundError("Membro não encontrado.")
        roles_rows = self.conn.execute(
            """
            SELECT r.id, r.name
            FROM org_member_roles mr
            JOIN org_custom_roles r ON r.id = mr.org_role_id
            WHERE mr.membership_id = ?
            """,
            (membership_id,),
        ).fetchall()
        sup_row = self.conn.execute(
            "SELECT supervisor_membership_id FROM hierarchy_links "
            "WHERE subordinate_membership_id = ?",
            (membership_id,),
        ).fetchone()
        scope_rows = self.conn.execute(
            "SELECT scope_type, branch_id FROM member_scopes WHERE membership_id = ?",
            (membership_id,),
        ).fetchall()
        branch_ids = [str(s[1]) for s in scope_rows if str(s[0]) == "branch" and s[1] is not None]
        eff_perms, _ = self._member_effective_permissions(membership_id)
        return OrgMemberDetailRead(
            membershipId=str(overview[0]),
            userId=str(overview[1]),
            userName=str(overview[2]),
            userEmail=str(overview[3]),
            status=str(overview[4]),
            legacyRoleId=str(overview[5]),
            orgRoleIds=[str(r[0]) for r in roles_rows],
            orgRoleNames=[str(r[1]) for r in roles_rows],
            scopeType="branch" if branch_ids else "organization",
            branchIds=branch_ids,
            supervisorMembershipId=str(sup_row[0]) if sup_row else None,
            effectivePermissions=eff_perms,
            createdAt=str(overview[6]),
            updatedAt=str(overview[7]),
        )

    def list_org_audit_logs(
        self, organization_id: str, user_id: str, *, require_perm: bool = True
    ) -> list[OrgAuditLogRead]:
        if require_perm:
            self._require_actor(organization_id, user_id, "org.view_audit")
        rows = self.conn.execute(
            """
            SELECT id, actor_user_id, action, resource_type, resource_id, metadata_json, created_at
            FROM audit_logs
            WHERE organization_id = ?
            ORDER BY created_at DESC
            LIMIT 50
            """,
            (organization_id,),
        ).fetchall()
        logs: list[OrgAuditLogRead] = []
        for row in rows:
            meta = None
            if row[5]:
                try:
                    meta = json.loads(str(row[5]))
                except json.JSONDecodeError:
                    meta = None
            logs.append(
                OrgAuditLogRead(
                    id=str(row[0]),
                    actorUserId=str(row[1]) if row[1] is not None else None,
                    action=str(row[2]),
                    resourceType=str(row[3]),
                    resourceId=str(row[4]),
                    metadata=meta,
                    createdAt=str(row[6]),
                )
            )
        return logs

    def list_org_branches_with_location(self, organization_id: str) -> list[OrgBranchSummaryRead]:
        b_rows = self.conn.execute(
            """
            SELECT b.id, b.organization_id, b.name, b.country_code, b.city,
                   b.commercial_address, b.is_headquarters,
                   bl.latitude, bl.longitude, bl.formatted_address, bl.city,
                   bl.state_region, bl.postal_code, bl.country_code, bl.geocode_source,
                   bl.pin_confirmed_at, bl.updated_at,
                   EXISTS(
                     SELECT 1 FROM verification_badges vb
                     WHERE vb.subject_type = 'branch'
                       AND vb.subject_id = b.id
                       AND vb.badge_code = 'physical_store_verified'
                       AND vb.status = 'active'
                   ),
                   b.commercial_whatsapp, b.commercial_phone, b.commercial_email,
                   b.opening_hours_json
            FROM branches b
            LEFT JOIN branch_locations bl ON bl.branch_id = b.id
            WHERE b.organization_id = ?
            ORDER BY b.is_headquarters DESC, b.name ASC
            """,
            (organization_id,),
        ).fetchall()

        verifs_by_branch = self._latest_verifications_map(organization_id)
        out: list[OrgBranchSummaryRead] = []
        for row in b_rows:
            branch_id = str(row[0])
            loc = None
            if row[7] is not None and row[8] is not None:
                source_val = str(row[14] or "manual_pin")
                geo_src: GeocodeSource = (
                    source_val
                    if source_val in ("geoapify", "manual_pin", "sandbox_geocode")
                    else "manual_pin"
                )
                loc = BranchLocationRead(
                    branchId=branch_id,
                    latitude=float(row[7]),
                    longitude=float(row[8]),
                    formattedAddress=str(row[9] or ""),
                    city=str(row[10] or row[4]),
                    stateRegion=str(row[11]) if row[11] is not None else None,
                    postalCode=str(row[12]) if row[12] is not None else None,
                    countryCode=str(row[13] or row[3]),
                    geocodeSource=geo_src,
                    pinConfirmed=row[15] is not None,
                    pinConfirmedAt=str(row[15]) if row[15] is not None else None,
                    updatedAt=str(row[16] or _utc_now()),
                )
            b_hours = None
            if len(row) > 21 and row[21]:
                try:
                    parsed = json.loads(str(row[21]))
                    if isinstance(parsed, dict):
                        b_hours = parsed
                except json.JSONDecodeError:
                    b_hours = None
            out.append(
                OrgBranchSummaryRead(
                    id=branch_id,
                    organizationId=str(row[1]),
                    name=str(row[2]),
                    countryCode=str(row[3]),
                    city=str(row[4]),
                    commercialAddress=str(row[5]) if row[5] is not None else None,
                    commercialWhatsapp=str(row[18]) if len(row) > 18 and row[18] else None,
                    commercialPhone=str(row[19]) if len(row) > 19 and row[19] else None,
                    commercialEmail=str(row[20]) if len(row) > 20 and row[20] else None,
                    openingHours=b_hours,
                    isHeadquarters=bool(row[6]),
                    location=loc,
                    physicalStoreVerified=bool(row[17]),
                    latestPhysicalVerification=verifs_by_branch.get(branch_id),
                )
            )
        return out

    def _latest_verifications_map(
        self, organization_id: str | None = None
    ) -> dict[str, BranchPhysicalVerificationRead]:
        where = "WHERE bpv.organization_id = ?" if organization_id else ""
        params = (organization_id,) if organization_id else ()
        rows = self.conn.execute(
            f"""
            SELECT bpv.id, bpv.branch_id, b.name, bpv.organization_id, o.name,
                   b.city, b.country_code, bpv.submitted_by_user_id, bpv.responsible_user_id,
                   u.name, bpv.status, bpv.facade_photo_key, bpv.address_evidence_key,
                   bpv.notes, bpv.location_pin_confirmed, bl.latitude, bl.longitude,
                   bl.formatted_address, bpv.review_reason, bpv.reviewed_at,
                   bpv.created_at, bpv.updated_at, u.email_verified,
                   ucp.email_confirmed_at, ucp.phone_confirmed_at
            FROM branch_physical_verifications bpv
            JOIN branches b ON b.id = bpv.branch_id
            JOIN organizations o ON o.id = bpv.organization_id
            JOIN user u ON u.id = bpv.responsible_user_id
            LEFT JOIN branch_locations bl ON bl.branch_id = bpv.branch_id
            LEFT JOIN user_contact_profiles ucp ON ucp.user_id = bpv.responsible_user_id
            {where}
            ORDER BY bpv.created_at DESC
            """,
            params,
        ).fetchall()
        latest: dict[str, BranchPhysicalVerificationRead] = {}
        for row in rows:
            branch_id = str(row[1])
            if branch_id in latest:
                continue
            resp_uid = str(row[8])
            id_verified = self._has_active_badge("user", resp_uid, "identity_verified")
            contact_ok = self._has_verified_contact(resp_uid)
            status_val = str(row[10])
            parsed_status: PhysicalVerificationStatus = (
                status_val
                if status_val in ("pending", "in_review", "approved", "rejected", "revoked")
                else "pending"
            )
            latest[branch_id] = BranchPhysicalVerificationRead(
                id=str(row[0]),
                branchId=branch_id,
                branchName=str(row[2]),
                organizationId=str(row[3]),
                organizationName=str(row[4]),
                city=str(row[5]),
                countryCode=str(row[6]),
                submittedByUserId=str(row[7]),
                responsibleUserId=resp_uid,
                responsibleName=str(row[9]),
                responsibleIdentityVerified=id_verified,
                responsibleContactVerified=contact_ok,
                status=parsed_status,
                facadePhotoKey=str(row[11]) if row[11] is not None else None,
                addressEvidenceKey=str(row[12]) if row[12] is not None else None,
                notes=str(row[13]) if row[13] is not None else None,
                locationPinConfirmed=bool(row[14]),
                latitude=float(row[15]) if row[15] is not None else None,
                longitude=float(row[16]) if row[16] is not None else None,
                formattedAddress=str(row[17]) if row[17] is not None else None,
                reviewReason=str(row[18]) if row[18] is not None else None,
                reviewedAt=str(row[19]) if row[19] is not None else None,
                createdAt=str(row[20]),
                updatedAt=str(row[21]),
            )
        return latest

    def _has_active_badge(self, subject_type: str, subject_id: str, badge_code: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM verification_badges
            WHERE subject_type = ? AND subject_id = ? AND badge_code = ? AND status = 'active'
            LIMIT 1
            """,
            (subject_type, subject_id, badge_code),
        ).fetchone()
        return row is not None

    def _has_verified_contact(self, user_id: str) -> bool:
        badge_row = self.conn.execute(
            """
            SELECT 1 FROM verification_badges
            WHERE subject_type = 'user' AND subject_id = ?
              AND badge_code IN ('email_confirmed', 'phone_confirmed')
              AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        if badge_row is not None:
            return True
        prof_row = self.conn.execute(
            """
            SELECT u.email_verified, ucp.email_confirmed_at, ucp.phone_confirmed_at
            FROM user u
            LEFT JOIN user_contact_profiles ucp ON ucp.user_id = u.id
            WHERE u.id = ?
            """,
            (user_id,),
        ).fetchone()
        if prof_row is None:
            return False
        return bool(prof_row[0]) or prof_row[1] is not None or prof_row[2] is not None

    def get_branch_location(
        self, organization_id: str, branch_id: str, actor_user_id: str
    ) -> BranchLocationRead | None:
        self._require_actor(organization_id, actor_user_id)
        b = self.conn.execute(
            "SELECT id FROM branches WHERE id = ? AND organization_id = ?",
            (branch_id, organization_id),
        ).fetchone()
        if b is None:
            raise ResourceNotFoundError("Filial não encontrada nesta organização.")
        row = self.conn.execute(
            """
            SELECT branch_id, latitude, longitude, formatted_address, city, state_region,
                   postal_code, country_code, geocode_source, pin_confirmed_at, updated_at
            FROM branch_locations WHERE branch_id = ?
            """,
            (branch_id,),
        ).fetchone()
        if row is None:
            return None
        source_val = str(row[8] or "manual_pin")
        geo_src: GeocodeSource = (
            source_val
            if source_val in ("geoapify", "manual_pin", "sandbox_geocode")
            else "manual_pin"
        )
        return BranchLocationRead(
            branchId=str(row[0]),
            latitude=float(row[1]),
            longitude=float(row[2]),
            formattedAddress=str(row[3]),
            city=str(row[4]),
            stateRegion=str(row[5]) if row[5] is not None else None,
            postalCode=str(row[6]) if row[6] is not None else None,
            countryCode=str(row[7]),
            geocodeSource=geo_src,
            pinConfirmed=row[9] is not None,
            pinConfirmedAt=str(row[9]) if row[9] is not None else None,
            updatedAt=str(row[10]),
        )

    def upsert_branch_location(
        self,
        organization_id: str,
        branch_id: str,
        actor_user_id: str,
        payload: BranchLocationUpsertRequest,
    ) -> BranchLocationRead:
        self._require_actor(organization_id, actor_user_id, "org.manage_branches")
        b = self.conn.execute(
            "SELECT id FROM branches WHERE id = ? AND organization_id = ?",
            (branch_id, organization_id),
        ).fetchone()
        if b is None:
            raise ResourceNotFoundError("Filial não encontrada nesta organização.")
        if not payload.pin_confirmed:
            raise BusinessRuleError(
                "pin_confirmation_required: confirme a posição do alfinete no mapa antes de salvar."
            )
        now = _utc_now()

        def _upsert() -> None:
            self.conn.execute(
                """
                INSERT INTO branch_locations (
                    branch_id, latitude, longitude, formatted_address, city,
                    state_region, postal_code, country_code, geocode_source,
                    pin_confirmed_at, confirmed_by_user_id, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(branch_id) DO UPDATE SET
                    latitude = excluded.latitude,
                    longitude = excluded.longitude,
                    formatted_address = excluded.formatted_address,
                    city = excluded.city,
                    state_region = excluded.state_region,
                    postal_code = excluded.postal_code,
                    country_code = excluded.country_code,
                    geocode_source = excluded.geocode_source,
                    pin_confirmed_at = excluded.pin_confirmed_at,
                    confirmed_by_user_id = excluded.confirmed_by_user_id,
                    updated_at = excluded.updated_at
                """,
                (
                    branch_id,
                    payload.latitude,
                    payload.longitude,
                    payload.formatted_address.strip(),
                    payload.city.strip(),
                    payload.state_region.strip() if payload.state_region else None,
                    payload.postal_code.strip() if payload.postal_code else None,
                    payload.country_code,
                    payload.geocode_source,
                    now,
                    actor_user_id,
                    now,
                ),
            )
            self.conn.execute(
                """
                UPDATE branches
                SET city = ?, country_code = ?, commercial_address = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.city.strip(),
                    payload.country_code,
                    payload.formatted_address.strip(),
                    now,
                    branch_id,
                ),
            )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="branch_location_pin_confirmed",
                resource_type="branch",
                resource_id=branch_id,
                metadata={
                    "latitude": payload.latitude,
                    "longitude": payload.longitude,
                    "source": payload.geocode_source,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        result = self.get_branch_location(organization_id, branch_id, actor_user_id)
        assert result is not None
        return result

    def submit_physical_verification(
        self,
        organization_id: str,
        branch_id: str,
        actor_user_id: str,
        payload: BranchPhysicalVerificationSubmitRequest,
    ) -> BranchPhysicalVerificationRead:
        self._require_actor(organization_id, actor_user_id, "verification.submit_branch")
        org_row = self._require_org(organization_id)
        if str(org_row[3]) != "dealer":
            raise BusinessRuleError(
                "Apenas organizações do tipo loja física ('dealer') podem solicitar "
                "o selo Loja Física Verificada."
            )

        raw_check = " ".join(
            filter(
                None,
                [
                    payload.document_kind,
                    payload.facade_photo_key,
                    payload.address_evidence_key,
                    payload.notes,
                ],
            )
        ).lower()
        for forbidden in FORBIDDEN_CORPORATE_DOC_TERMS:
            if forbidden in raw_check:
                raise BusinessRuleError(
                    "Documentos empresariais não são aceitos nem exigidos pela plataforma."
                )

        b = self.conn.execute(
            "SELECT id FROM branches WHERE id = ? AND organization_id = ?",
            (branch_id, organization_id),
        ).fetchone()
        if b is None:
            raise ResourceNotFoundError("Filial não encontrada nesta organização.")

        loc = self.conn.execute(
            "SELECT pin_confirmed_at FROM branch_locations WHERE branch_id = ?",
            (branch_id,),
        ).fetchone()
        if loc is None or loc[0] is None:
            raise BusinessRuleError(
                "pin_confirmation_required: confirme a localização da filial no mapa antes de "
                "solicitar a verificação física."
            )

        facade_key = (payload.facade_photo_key or "").strip() or None
        addr_key = (payload.address_evidence_key or "").strip() or None
        if not facade_key and not addr_key:
            raise BusinessRuleError(
                "physical_evidence_required: o alfinete no mapa sozinho não comprova existência "
                "física; informe foto da fachada ou evidência de endereço físico."
            )

        responsible_user_id = payload.responsible_user_id or actor_user_id
        if responsible_user_id != actor_user_id:
            resp_mem = self.conn.execute(
                """
                SELECT 1 FROM memberships
                WHERE organization_id = ? AND user_id = ? AND status = 'active'
                """,
                (organization_id, responsible_user_id),
            ).fetchone()
            if resp_mem is None:
                raise PermissionDeniedError("Responsável precisa pertencer a esta organização.")

        if not self._has_active_badge("user", responsible_user_id, "identity_verified"):
            raise BusinessRuleError(
                "responsible_identity_required: o responsável pela filial precisa estar com "
                "a identidade pessoal verificada."
            )
        if not self._has_verified_contact(responsible_user_id):
            raise BusinessRuleError(
                "responsible_contact_required: o responsável precisa estar com contato verificado."
            )

        verif_id = str(uuid4())
        now = _utc_now()

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO branch_physical_verifications (
                    id, branch_id, organization_id, submitted_by_user_id, responsible_user_id,
                    status, facade_photo_key, address_evidence_key, notes,
                    location_pin_confirmed, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, 1, ?, ?)
                """,
                (
                    verif_id,
                    branch_id,
                    organization_id,
                    actor_user_id,
                    responsible_user_id,
                    facade_key,
                    addr_key,
                    payload.notes.strip() if payload.notes else None,
                    now,
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="branch_physical_verification_submitted",
                resource_type="branch",
                resource_id=branch_id,
                metadata={"verificationId": verif_id},
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        latest = self._latest_verifications_map(organization_id).get(branch_id)
        assert latest is not None
        return latest

    def list_admin_physical_verifications(
        self,
        actor_user_id: str,
        status_filter: Literal[
            "all", "pending", "in_review", "approved", "rejected", "revoked"
        ] = "all",
    ) -> list[BranchPhysicalVerificationRead]:
        if not self._is_platform_admin(actor_user_id):
            raise PermissionDeniedError("Acesso exclusivo à administração da plataforma.")
        where = "" if status_filter == "all" else "WHERE bpv.status = ?"
        params = () if status_filter == "all" else (status_filter,)
        rows = self.conn.execute(
            f"""
            SELECT bpv.id, bpv.branch_id, b.name, bpv.organization_id, o.name,
                   b.city, b.country_code, bpv.submitted_by_user_id, bpv.responsible_user_id,
                   u.name, bpv.status, bpv.facade_photo_key, bpv.address_evidence_key,
                   bpv.notes, bpv.location_pin_confirmed, bl.latitude, bl.longitude,
                   bl.formatted_address, bpv.review_reason, bpv.reviewed_at,
                   bpv.created_at, bpv.updated_at
            FROM branch_physical_verifications bpv
            JOIN branches b ON b.id = bpv.branch_id
            JOIN organizations o ON o.id = bpv.organization_id
            JOIN user u ON u.id = bpv.responsible_user_id
            LEFT JOIN branch_locations bl ON bl.branch_id = bpv.branch_id
            {where}
            ORDER BY CASE bpv.status WHEN 'pending' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END,
                     bpv.created_at DESC
            """,
            params,
        ).fetchall()
        results: list[BranchPhysicalVerificationRead] = []
        for row in rows:
            resp_uid = str(row[8])
            st = str(row[10])
            parsed_status: PhysicalVerificationStatus = (
                st
                if st in ("pending", "in_review", "approved", "rejected", "revoked")
                else "pending"
            )
            results.append(
                BranchPhysicalVerificationRead(
                    id=str(row[0]),
                    branchId=str(row[1]),
                    branchName=str(row[2]),
                    organizationId=str(row[3]),
                    organizationName=str(row[4]),
                    city=str(row[5]),
                    countryCode=str(row[6]),
                    submittedByUserId=str(row[7]),
                    responsibleUserId=resp_uid,
                    responsibleName=str(row[9]),
                    responsibleIdentityVerified=self._has_active_badge(
                        "user", resp_uid, "identity_verified"
                    ),
                    responsibleContactVerified=self._has_verified_contact(resp_uid),
                    status=parsed_status,
                    facadePhotoKey=str(row[11]) if row[11] is not None else None,
                    addressEvidenceKey=str(row[12]) if row[12] is not None else None,
                    notes=str(row[13]) if row[13] is not None else None,
                    locationPinConfirmed=bool(row[14]),
                    latitude=float(row[15]) if row[15] is not None else None,
                    longitude=float(row[16]) if row[16] is not None else None,
                    formattedAddress=str(row[17]) if row[17] is not None else None,
                    reviewReason=str(row[18]) if row[18] is not None else None,
                    reviewedAt=str(row[19]) if row[19] is not None else None,
                    createdAt=str(row[20]),
                    updatedAt=str(row[21]),
                )
            )
        return results

    def review_physical_verification(
        self,
        verification_id: str,
        actor_user_id: str,
        payload: BranchPhysicalVerificationReviewRequest,
    ) -> BranchPhysicalVerificationRead:
        if not self._is_platform_admin(actor_user_id):
            raise PermissionDeniedError("Acesso exclusivo à administração da plataforma.")
        row = self.conn.execute(
            """
            SELECT bpv.id, bpv.branch_id, bpv.organization_id, bpv.responsible_user_id,
                   bpv.facade_photo_key, bpv.address_evidence_key, bpv.location_pin_confirmed,
                   o.org_type
            FROM branch_physical_verifications bpv
            JOIN organizations o ON o.id = bpv.organization_id
            WHERE bpv.id = ?
            """,
            (verification_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Solicitação de verificação física não encontrada.")
        branch_id = str(row[1])
        organization_id = str(row[2])
        responsible_user_id = str(row[3])
        if payload.status in ("rejected", "revoked") and (
            not payload.reason or len(payload.reason.strip()) < 3
        ):
            raise BusinessRuleError("Informe o motivo para rejeitar ou revogar a verificação.")

        if payload.status == "approved":
            if str(row[7]) != "dealer":
                raise BusinessRuleError(
                    "Somente filial de loja física ('dealer') pode ser aprovada."
                )
            if not bool(row[6]):
                raise BusinessRuleError("Filial sem alfinete confirmado não pode ser aprovada.")
            if not row[4] and not row[5]:
                raise BusinessRuleError("Filial sem evidência física não pode ser aprovada.")
            if not self._has_active_badge("user", responsible_user_id, "identity_verified"):
                raise BusinessRuleError("Responsável precisa estar com identidade verificada.")

        now = _utc_now()

        def _review() -> None:
            self.conn.execute(
                """
                UPDATE branch_physical_verifications
                SET status = ?, reviewer_user_id = ?, review_reason = ?,
                    reviewed_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.status,
                    actor_user_id,
                    payload.reason.strip() if payload.reason else None,
                    now,
                    now,
                    verification_id,
                ),
            )
            if payload.status == "approved":
                self.conn.execute(
                    """
                    INSERT INTO verification_badges (
                        id, subject_type, subject_id, badge_code, status,
                        granted_by_user_id, reason, granted_at, revoked_at
                    ) VALUES (?, 'branch', ?, 'physical_store_verified', 'active', ?, ?, ?, NULL)
                    ON CONFLICT(subject_type, subject_id, badge_code) DO UPDATE SET
                        status = 'active',
                        granted_by_user_id = excluded.granted_by_user_id,
                        reason = excluded.reason,
                        granted_at = excluded.granted_at,
                        revoked_at = NULL
                    """,
                    (
                        str(uuid4()),
                        branch_id,
                        actor_user_id,
                        payload.reason.strip() if payload.reason else "Existência física aprovada",
                        now,
                    ),
                )
            elif payload.status in ("rejected", "revoked"):
                self.conn.execute(
                    """
                    UPDATE verification_badges
                    SET status = 'revoked', revoked_at = ?
                    WHERE subject_type = 'branch' AND subject_id = ?
                      AND badge_code = 'physical_store_verified'
                    """,
                    (now, branch_id),
                )
            self._write_audit(
                actor_user_id=actor_user_id,
                organization_id=organization_id,
                action="branch_physical_verification_reviewed",
                resource_type="branch",
                resource_id=branch_id,
                metadata={
                    "verificationId": verification_id,
                    "status": payload.status,
                    "reason": payload.reason,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_review)
        all_rows = self.list_admin_physical_verifications(actor_user_id, "all")
        for item in all_rows:
            if item.id == verification_id:
                return item
        raise ResourceNotFoundError("Solicitação não encontrada após revisão.")
