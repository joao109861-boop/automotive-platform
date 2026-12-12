"""Repositório SQL para Matriz Editável de Planos × Funcionalidades e versionamento."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.commercial.repository import CommercialRepository
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.plan_matrix.constants import (
    DEFAULT_ADDONS,
    DEFAULT_MATRIX_CELLS,
    FEATURE_CATALOG,
    REV02_PLANS,
)
from app.modules.plan_matrix.schemas import (
    AddOnProductRead,
    AdminMatrixCellRead,
    AdminPlanFeatureCellUpdateRequest,
    AdminPlanMatrixResponse,
    EffectivePolicy,
    MatrixFeatureRead,
    MatrixPlanRead,
    PlanFeatureVersionRead,
    PublicMatrixCellRead,
    PublicPlanMatrixResponse,
)

VALID_ACCESS_MODES = {
    "included",
    "excluded",
    "quota",
    "unlimited",
    "addon",
    "verification_required",
    "premium",
    "custom",
    "future_disabled",
}

VALID_EFFECTIVE_POLICIES = {"immediate", "new_subscriptions_only", "next_billing_cycle"}


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class PlanMatrixRepository:
    """Gerencia seed, leitura pública/administrativa, edição com versionamento e auditoria."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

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

    def ensure_seeded(self) -> None:
        CommercialRepository(self.conn).ensure_seeded()
        feat_count_row = self.conn.execute("SELECT COUNT(*) FROM features").fetchone()
        plan_count_row = self.conn.execute(
            "SELECT COUNT(*) FROM plans WHERE code = 'enterprise'"
        ).fetchone()
        cell_count_row = self.conn.execute("SELECT COUNT(*) FROM plan_features").fetchone()
        if (
            feat_count_row
            and int(feat_count_row[0]) >= len(FEATURE_CATALOG)
            and plan_count_row
            and int(plan_count_row[0]) >= 1
            and cell_count_row
            and int(cell_count_row[0]) >= len(FEATURE_CATALOG)
        ):
            return

        now = _utc_now()

        def _seed() -> None:
            for plan in REV02_PLANS:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO plans (
                        code, name, target_profile_type, billing_cycle, amount_minor,
                        currency_code, unlimited_listings, ai_credits_monthly_allowance,
                        pricing_status, is_sandbox, is_active, created_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, 'sandbox_pending_commercial_approval', 1, 1, ?
                    )
                    """,
                    (
                        str(plan["code"]),
                        str(plan["name"]),
                        str(plan["target_profile_type"]),
                        str(plan["billing_cycle"]),
                        int(plan["amount_minor"]),  # type: ignore[arg-type]
                        str(plan["currency_code"]),
                        1 if plan["unlimited_listings"] else 0,
                        int(plan["ai_credits_monthly_allowance"]),  # type: ignore[arg-type]
                        now,
                    ),
                )
            for feat in FEATURE_CATALOG:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO features (
                        key, category, name_pt, name_es, description_pt, description_es,
                        value_type, requires_verification, is_premium_flag, is_active, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        str(feat["key"]),
                        str(feat["category"]),
                        str(feat["namePt"]),
                        str(feat["nameEs"]),
                        str(feat["descriptionPt"]),
                        str(feat["descriptionEs"]),
                        str(feat["valueType"]),
                        1 if feat["requiresVerification"] else 0,
                        1 if feat["isPremiumFlag"] else 0,
                        now,
                    ),
                )

            all_plan_codes = [
                str(r[0])
                for r in self.conn.execute("SELECT code FROM plans WHERE is_active = 1").fetchall()
            ]
            for plan_code in all_plan_codes:
                legacy_map = DEFAULT_MATRIX_CELLS.get(plan_code)
                if legacy_map is None:
                    if plan_code.startswith("pro_"):
                        legacy_map = DEFAULT_MATRIX_CELLS["prof_basic"]
                    else:
                        legacy_map = DEFAULT_MATRIX_CELLS["prof_plus"]
                for feat in FEATURE_CATALOG:
                    feat_key = str(feat["key"])
                    access_mode, quota_limit = legacy_map.get(feat_key, ("excluded", None))
                    self.conn.execute(
                        """
                        INSERT OR IGNORE INTO plan_features (
                            id, plan_code, feature_key, access_mode, quota_limit,
                            is_public_visible, effective_policy, version_number,
                            updated_by_user_id, updated_at
                        ) VALUES (?, ?, ?, ?, ?, 1, 'immediate', 1, NULL, ?)
                        """,
                        (str(uuid4()), plan_code, feat_key, access_mode, quota_limit, now),
                    )

            for addon in DEFAULT_ADDONS:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO add_on_products (
                        code, name_pt, name_es, feature_key, quota_increment,
                        amount_minor, currency_code, is_active, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        str(addon["code"]),
                        str(addon["namePt"]),
                        str(addon["nameEs"]),
                        str(addon["featureKey"]) if addon["featureKey"] else None,
                        int(addon["quotaIncrement"])  # type: ignore[arg-type]
                        if addon["quotaIncrement"] is not None
                        else None,
                        int(addon["amountMinor"]),  # type: ignore[arg-type]
                        str(addon["currencyCode"]),
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _load_plans(
        self, profile: str | None = None, plan_code: str | None = None
    ) -> list[MatrixPlanRead]:
        clauses = ["is_active = 1"]
        params: list[Any] = []
        if profile:
            clauses.append("target_profile_type = ?")
            params.append(profile)
        if plan_code:
            clauses.append("code = ?")
            params.append(plan_code)
        where = "WHERE " + " AND ".join(clauses)
        rows = self.conn.execute(
            f"""
            SELECT code, name, target_profile_type, billing_cycle, amount_minor,
                   currency_code, unlimited_listings, ai_credits_monthly_allowance, is_sandbox
            FROM plans {where}
            ORDER BY amount_minor ASC, code ASC
            """,
            tuple(params),
        ).fetchall()
        return [
            MatrixPlanRead(
                code=str(r[0]),
                name=str(r[1]),
                targetProfileType=str(r[2]),
                billingCycle=str(r[3]),
                amountMinor=int(r[4]),
                currencyCode=str(r[5]),
                unlimitedListings=bool(r[6]),
                aiCreditsMonthlyAllowance=int(r[7]),
                isSandbox=bool(r[8]),
            )
            for r in rows
        ]

    def _load_features(self, category: str | None = None) -> list[MatrixFeatureRead]:
        clauses = ["is_active = 1"]
        params: list[Any] = []
        if category:
            clauses.append("category = ?")
            params.append(category)
        where = "WHERE " + " AND ".join(clauses)
        rows = self.conn.execute(
            f"""
            SELECT key, category, name_pt, name_es, description_pt, description_es,
                   value_type, requires_verification, is_premium_flag
            FROM features {where}
            ORDER BY category ASC, key ASC
            """,
            tuple(params),
        ).fetchall()
        return [
            MatrixFeatureRead(
                key=str(r[0]),
                category=str(r[1]),
                namePt=str(r[2]),
                nameEs=str(r[3]),
                descriptionPt=str(r[4]),
                descriptionEs=str(r[5]),
                valueType=str(r[6]),
                requiresVerification=bool(r[7]),
                isPremiumFlag=bool(r[8]),
            )
            for r in rows
        ]

    def _load_addons(self) -> list[AddOnProductRead]:
        rows = self.conn.execute(
            """
            SELECT code, name_pt, name_es, feature_key, quota_increment, amount_minor, currency_code
            FROM add_on_products WHERE is_active = 1 ORDER BY amount_minor ASC
            """
        ).fetchall()
        return [
            AddOnProductRead(
                code=str(r[0]),
                namePt=str(r[1]),
                nameEs=str(r[2]),
                featureKey=str(r[3]) if r[3] is not None else None,
                quotaIncrement=int(r[4]) if r[4] is not None else None,
                amountMinor=int(r[5]),
                currencyCode=str(r[6]),
            )
            for r in rows
        ]

    def get_public_matrix(
        self, *, profile: str | None = None, category: str | None = None
    ) -> PublicPlanMatrixResponse:
        self.ensure_seeded()
        plans = self._load_plans(profile=profile)
        features = self._load_features(category=category)
        plan_codes = {p.code for p in plans}
        feat_keys = {f.key for f in features}
        rows = self.conn.execute(
            """
            SELECT plan_code, feature_key, access_mode, quota_limit
            FROM plan_features
            WHERE is_public_visible = 1 AND access_mode != 'future_disabled'
            """
        ).fetchall()
        cells = [
            PublicMatrixCellRead(
                planCode=str(r[0]),
                featureKey=str(r[1]),
                accessMode=str(r[2]) if str(r[2]) in VALID_ACCESS_MODES else "excluded",  # type: ignore[arg-type]
                quotaLimit=int(r[3]) if r[3] is not None else None,
            )
            for r in rows
            if str(r[0]) in plan_codes and str(r[1]) in feat_keys
        ]
        return PublicPlanMatrixResponse(
            plans=plans,
            features=features,
            cells=cells,
            addOns=self._load_addons(),
        )

    def get_admin_matrix(
        self,
        actor_user_id: str,
        *,
        profile: str | None = None,
        category: str | None = None,
        plan_code: str | None = None,
    ) -> AdminPlanMatrixResponse:
        if not self._is_platform_admin(actor_user_id):
            raise PermissionDeniedError("Acesso exclusivo à administração da plataforma.")
        self.ensure_seeded()
        plans = self._load_plans(profile=profile, plan_code=plan_code)
        features = self._load_features(category=category)
        plan_codes = {p.code for p in plans}
        feat_keys = {f.key for f in features}
        rows = self.conn.execute(
            """
            SELECT plan_code, feature_key, access_mode, quota_limit,
                   is_public_visible, effective_policy, version_number, updated_at
            FROM plan_features
            """
        ).fetchall()
        cells: list[AdminMatrixCellRead] = []
        for r in rows:
            if str(r[0]) not in plan_codes or str(r[1]) not in feat_keys:
                continue
            mode_val = str(r[2])
            policy_val = str(r[5])
            cells.append(
                AdminMatrixCellRead(
                    planCode=str(r[0]),
                    featureKey=str(r[1]),
                    accessMode=(
                        mode_val if mode_val in VALID_ACCESS_MODES else "excluded"  # type: ignore[arg-type]
                    ),
                    quotaLimit=int(r[3]) if r[3] is not None else None,
                    isPublicVisible=bool(r[4]),
                    effectivePolicy=(
                        policy_val
                        if policy_val in VALID_EFFECTIVE_POLICIES
                        else "immediate"  # type: ignore[arg-type]
                    ),
                    versionNumber=int(r[6]),
                    updatedAt=str(r[7]),
                )
            )
        versions = self.list_versions(actor_user_id, limit=25)
        return AdminPlanMatrixResponse(
            plans=plans,
            features=features,
            cells=cells,
            addOns=self._load_addons(),
            recentVersions=versions,
        )

    def update_admin_cell(
        self,
        actor_user_id: str,
        plan_code: str,
        feature_key: str,
        payload: AdminPlanFeatureCellUpdateRequest,
    ) -> AdminMatrixCellRead:
        if not self._is_platform_admin(actor_user_id):
            raise PermissionDeniedError("Acesso exclusivo à administração da plataforma.")
        self.ensure_seeded()
        plan_row = self.conn.execute("SELECT 1 FROM plans WHERE code = ?", (plan_code,)).fetchone()
        if plan_row is None:
            raise ResourceNotFoundError("Plano não encontrado.")
        feat_row = self.conn.execute(
            "SELECT 1 FROM features WHERE key = ?", (feature_key,)
        ).fetchone()
        if feat_row is None:
            raise ResourceNotFoundError("Funcionalidade não encontrada.")

        if payload.access_mode == "quota" and payload.quota_limit is None:
            raise BusinessRuleError("Modo 'quota' exige preenchimento de quotaLimit.")
        quota_val = payload.quota_limit if payload.access_mode == "quota" else None

        existing = self.conn.execute(
            """
            SELECT id, access_mode, quota_limit, is_public_visible, effective_policy, version_number
            FROM plan_features WHERE plan_code = ? AND feature_key = ?
            """,
            (plan_code, feature_key),
        ).fetchone()

        prev_json = (
            json.dumps(
                {
                    "accessMode": str(existing[1]),
                    "quotaLimit": existing[2],
                    "isPublicVisible": bool(existing[3]),
                    "effectivePolicy": str(existing[4]),
                    "versionNumber": int(existing[5]),
                },
                ensure_ascii=False,
            )
            if existing is not None
            else None
        )
        next_version = (int(existing[5]) + 1) if existing is not None else 1
        new_json = json.dumps(
            {
                "accessMode": payload.access_mode,
                "quotaLimit": quota_val,
                "isPublicVisible": payload.is_public_visible,
                "effectivePolicy": payload.effective_policy,
                "versionNumber": next_version,
            },
            ensure_ascii=False,
        )
        now = _utc_now()
        cell_id = str(existing[0]) if existing is not None else str(uuid4())

        def _save() -> None:
            if existing is not None:
                self.conn.execute(
                    """
                    UPDATE plan_features
                    SET access_mode = ?, quota_limit = ?, is_public_visible = ?,
                        effective_policy = ?, version_number = ?, updated_by_user_id = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        payload.access_mode,
                        quota_val,
                        1 if payload.is_public_visible else 0,
                        payload.effective_policy,
                        next_version,
                        actor_user_id,
                        now,
                        cell_id,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO plan_features (
                        id, plan_code, feature_key, access_mode, quota_limit,
                        is_public_visible, effective_policy, version_number,
                        updated_by_user_id, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cell_id,
                        plan_code,
                        feature_key,
                        payload.access_mode,
                        quota_val,
                        1 if payload.is_public_visible else 0,
                        payload.effective_policy,
                        next_version,
                        actor_user_id,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO plan_feature_versions (
                    id, plan_code, feature_key, version_number, previous_json,
                    new_json, effective_policy, changed_by_user_id, reason, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    plan_code,
                    feature_key,
                    next_version,
                    prev_json,
                    new_json,
                    payload.effective_policy,
                    actor_user_id,
                    payload.reason.strip() if payload.reason else None,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO audit_logs (
                    id, actor_user_id, organization_id, action,
                    resource_type, resource_id, metadata_json, created_at
                ) VALUES (?, ?, NULL, 'plan_matrix_cell_updated', 'plan_feature', ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    actor_user_id,
                    f"{plan_code}:{feature_key}",
                    json.dumps(
                        {
                            "versionNumber": next_version,
                            "accessMode": payload.access_mode,
                            "quotaLimit": quota_val,
                            "reason": payload.reason,
                        },
                        ensure_ascii=False,
                    ),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return AdminMatrixCellRead(
            planCode=plan_code,
            featureKey=feature_key,
            accessMode=payload.access_mode,
            quotaLimit=quota_val,
            isPublicVisible=payload.is_public_visible,
            effectivePolicy=payload.effective_policy,
            versionNumber=next_version,
            updatedAt=now,
        )

    def list_versions(
        self, actor_user_id: str, limit: int = 30
    ) -> list[PlanFeatureVersionRead]:
        if not self._is_platform_admin(actor_user_id):
            raise PermissionDeniedError("Acesso exclusivo à administração da plataforma.")
        rows = self.conn.execute(
            """
            SELECT id, plan_code, feature_key, version_number, previous_json,
                   new_json, effective_policy, changed_by_user_id, reason, created_at
            FROM plan_feature_versions
            ORDER BY created_at DESC, version_number DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        out: list[PlanFeatureVersionRead] = []
        for r in rows:
            policy_val = str(r[6])
            eff_pol: EffectivePolicy = (
                policy_val
                if policy_val in VALID_EFFECTIVE_POLICIES
                else "immediate"  # type: ignore[assignment]
            )
            out.append(
                PlanFeatureVersionRead(
                    id=str(r[0]),
                    planCode=str(r[1]),
                    featureKey=str(r[2]),
                    versionNumber=int(r[3]),
                    previousJson=str(r[4]) if r[4] is not None else None,
                    newJson=str(r[5]),
                    effectivePolicy=eff_pol,
                    changedByUserId=str(r[7]) if r[7] is not None else None,
                    reason=str(r[8]) if r[8] is not None else None,
                    createdAt=str(r[9]),
                )
            )
        return out
