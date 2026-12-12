"""Schemas Pydantic (OpenAPI camelCase) para Matriz Editável de Planos × Funcionalidades."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

AccessMode = Literal[
    "included",
    "excluded",
    "quota",
    "unlimited",
    "addon",
    "verification_required",
    "premium",
    "custom",
    "future_disabled",
]
EffectivePolicy = Literal["immediate", "new_subscriptions_only", "next_billing_cycle"]


class MatrixPlanRead(BaseModel):
    code: str
    name: str
    target_profile_type: str = Field(alias="targetProfileType")
    billing_cycle: str = Field(alias="billingCycle")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: str = Field(alias="currencyCode")
    unlimited_listings: bool = Field(alias="unlimitedListings")
    ai_credits_monthly_allowance: int = Field(alias="aiCreditsMonthlyAllowance")
    is_sandbox: bool = Field(alias="isSandbox")

    model_config = {"populate_by_name": True}


class MatrixFeatureRead(BaseModel):
    key: str
    category: str
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")
    description_pt: str = Field(alias="descriptionPt")
    description_es: str = Field(alias="descriptionEs")
    value_type: str = Field(alias="valueType")
    requires_verification: bool = Field(alias="requiresVerification")
    is_premium_flag: bool = Field(alias="isPremiumFlag")

    model_config = {"populate_by_name": True}


class PublicMatrixCellRead(BaseModel):
    plan_code: str = Field(alias="planCode")
    feature_key: str = Field(alias="featureKey")
    access_mode: AccessMode = Field(alias="accessMode")
    quota_limit: int | None = Field(alias="quotaLimit")

    model_config = {"populate_by_name": True}


class AdminMatrixCellRead(PublicMatrixCellRead):
    is_public_visible: bool = Field(alias="isPublicVisible")
    effective_policy: EffectivePolicy = Field(alias="effectivePolicy")
    version_number: int = Field(alias="versionNumber")
    updated_at: str = Field(alias="updatedAt")


class AddOnProductRead(BaseModel):
    code: str
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")
    feature_key: str | None = Field(alias="featureKey")
    quota_increment: int | None = Field(alias="quotaIncrement")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: str = Field(alias="currencyCode")

    model_config = {"populate_by_name": True}


class PlanFeatureVersionRead(BaseModel):
    id: str
    plan_code: str = Field(alias="planCode")
    feature_key: str = Field(alias="featureKey")
    version_number: int = Field(alias="versionNumber")
    previous_json: str | None = Field(alias="previousJson")
    new_json: str = Field(alias="newJson")
    effective_policy: EffectivePolicy = Field(alias="effectivePolicy")
    changed_by_user_id: str | None = Field(alias="changedByUserId")
    reason: str | None
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class PublicPlanMatrixResponse(BaseModel):
    plans: list[MatrixPlanRead]
    features: list[MatrixFeatureRead]
    cells: list[PublicMatrixCellRead]
    add_ons: list[AddOnProductRead] = Field(alias="addOns")

    model_config = {"populate_by_name": True}


class AdminPlanMatrixResponse(BaseModel):
    plans: list[MatrixPlanRead]
    features: list[MatrixFeatureRead]
    cells: list[AdminMatrixCellRead]
    add_ons: list[AddOnProductRead] = Field(alias="addOns")
    recent_versions: list[PlanFeatureVersionRead] = Field(alias="recentVersions")

    model_config = {"populate_by_name": True}


class AdminPlanFeatureCellUpdateRequest(BaseModel):
    access_mode: AccessMode = Field(alias="accessMode")
    quota_limit: int | None = Field(default=None, ge=0, le=100000, alias="quotaLimit")
    is_public_visible: bool = Field(default=True, alias="isPublicVisible")
    effective_policy: EffectivePolicy = Field(default="immediate", alias="effectivePolicy")
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}
