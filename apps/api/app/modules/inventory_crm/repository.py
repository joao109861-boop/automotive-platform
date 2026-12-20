"""Repositório SQL para Estoque, Permanência, Transferências Atômicas, Vendas e CRM WhatsApp."""

from __future__ import annotations

import json
import urllib.parse
from dataclasses import dataclass
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.inventory_crm.metrics import (
    classify_aging_bucket,
    compute_mean_and_median,
    elapsed_hours_and_days,
    normalize_utc_iso,
    parse_utc_iso,
    utc_now_iso,
)
from app.modules.inventory_crm.schemas import (
    AgingBucketRead,
    AnalyticsSummaryRead,
    CrmActivityCreateRequest,
    CrmActivityRead,
    CrmActivityType,
    CrmContactCreateRequest,
    CrmContactRead,
    CrmLeadCreateRequest,
    CrmLeadRead,
    CrmLeadUpdateRequest,
    CrmOverviewResponse,
    CrmStage,
    CrmWhatsAppIntentRequest,
    CrmWhatsAppIntentResponse,
    CurrencyCode,
    ExitReason,
    FinancialBreakdownItemRead,
    FinancialSummaryRead,
    InventoryDashboardResponse,
    InventoryExitRequest,
    InventoryMovementRead,
    InventoryPeriodCreateRequest,
    InventoryPeriodRead,
    InventoryStatusUpdateRequest,
    InventoryTransferRequest,
    InventoryTransferResponse,
    SalesRecordCreateRequest,
    SalesRecordRead,
    StockCategory,
    StockStatus,
    StoreEventCreateRequest,
    StoreEventRead,
)
from app.modules.org_hierarchy.repository import OrgHierarchyRepository

THIRD_PARTY_CATEGORIES = {"consigned", "intermediated", "shared"}
ALL_CRM_STAGES: tuple[CrmStage, ...] = (
    "interest",
    "contact_confirmed",
    "qualification",
    "proposal",
    "negotiation",
    "won",
    "lost",
)


@dataclass
class AccessContext:
    user_id: str
    organization_id: str | None
    scoped_branch_ids: set[str] | None
    can_view_finance: bool


class InventoryCrmRepository:
    """Gerencia ciclos de estoque, transferências, aging, financeiro declarado e CRM WhatsApp."""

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
                utc_now_iso(),
            ),
        )

    def _resolve_context(
        self,
        user_id: str,
        organization_id: str | None,
        required_org_permission: str | None = None,
    ) -> AccessContext:
        if organization_id:
            org_repo = OrgHierarchyRepository(self.conn)
            membership_id, perms, is_owner = org_repo._require_actor(
                organization_id, user_id, required_org_permission
            )
            scope_rows = self.conn.execute(
                "SELECT scope_type, branch_id FROM member_scopes WHERE membership_id = ?",
                (membership_id,),
            ).fetchall()
            branch_ids = {
                str(r[1]) for r in scope_rows if str(r[0]) == "branch" and r[1] is not None
            }
            return AccessContext(
                user_id=user_id,
                organization_id=organization_id,
                scoped_branch_ids=branch_ids if branch_ids else None,
                can_view_finance=is_owner or "finance.view" in perms,
            )

        prof_rows = self.conn.execute(
            "SELECT profile_type FROM profiles WHERE user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchall()
        types = {str(r[0]) for r in prof_rows}
        if not types.intersection({"independent_pro", "dealer", "admin"}):
            raise PermissionDeniedError(
                "Acesso exclusivo a perfis profissionais (Loja Física ou Independente PRO)."
            )
        return AccessContext(
            user_id=user_id,
            organization_id=None,
            scoped_branch_ids=None,
            can_view_finance=True,
        )

    def _assert_branch_in_scope(
        self, ctx: AccessContext, branch_id: str | None
    ) -> None:
        if branch_id is None:
            if ctx.scoped_branch_ids is not None:
                raise PermissionDeniedError(
                    "Usuário restrito a filiais específicas não pode operar sem filial definida."
                )
            return
        if ctx.organization_id is None:
            raise BusinessRuleError("Filial só pode ser vinculada quando há organização.")
        row = self.conn.execute(
            "SELECT 1 FROM branches WHERE id = ? AND organization_id = ?",
            (branch_id, ctx.organization_id),
        ).fetchone()
        if row is None:
            raise PermissionDeniedError("Filial não pertence à organização selecionada.")
        if ctx.scoped_branch_ids is not None and branch_id not in ctx.scoped_branch_ids:
            raise PermissionDeniedError("Filial fora do escopo autorizado deste membro.")

    def _fetch_vehicle_ownership(self, vehicle_id: str) -> tuple[str, str | None]:
        row = self.conn.execute(
            "SELECT owner_user_id, organization_id FROM vehicles WHERE id = ?",
            (vehicle_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Veículo físico não encontrado.")
        return str(row[0]), (str(row[1]) if row[1] is not None else None)

    def _assert_vehicle_access(self, ctx: AccessContext, vehicle_id: str) -> None:
        veh_owner, veh_org = self._fetch_vehicle_ownership(vehicle_id)
        if ctx.organization_id:
            if veh_org is not None and veh_org != ctx.organization_id:
                raise PermissionDeniedError("Veículo pertence a outra organização.")
            if veh_org is None and veh_owner != ctx.user_id:
                org_member = self.conn.execute(
                    """
                    SELECT 1 FROM memberships
                    WHERE organization_id = ? AND user_id = ? AND status = 'active'
                    """,
                    (ctx.organization_id, veh_owner),
                ).fetchone()
                if org_member is None:
                    raise PermissionDeniedError("Veículo pertence a outro usuário.")
        else:
            if veh_org is not None or veh_owner != ctx.user_id:
                raise PermissionDeniedError("Veículo pertence a outro usuário ou organização.")

    def _load_origin_entry_map(self, origin_ids: list[str]) -> dict[str, str]:
        unique = list({oid for oid in origin_ids if oid})
        if not unique:
            return {}
        placeholders = ",".join("?" for _ in unique)
        rows = self.conn.execute(
            f"SELECT id, stock_entry_at FROM inventory_periods WHERE id IN ({placeholders})",
            tuple(unique),
        ).fetchall()
        return {str(r[0]): str(r[1]) for r in rows}

    def _row_to_period_read(
        self,
        row: tuple[Any, ...],
        *,
        reference_at: str,
        can_view_finance: bool,
        origin_entry_map: dict[str, str],
    ) -> InventoryPeriodRead:
        period_id = str(row[0])
        entry_iso = str(row[10])
        exit_iso = str(row[11]) if row[11] is not None else None
        origin_cycle_id = str(row[6]) if row[6] is not None else None
        end_ref = exit_iso or reference_at
        elapsed_h, elapsed_d = elapsed_hours_and_days(entry_iso, end_ref)

        root_entry = (
            origin_entry_map.get(origin_cycle_id, entry_iso) if origin_cycle_id else entry_iso
        )
        _, consolidated_d = elapsed_hours_and_days(root_entry, end_ref)

        listing_pub = str(row[14]) if row[14] is not None else None
        listing_days: float | None = None
        if listing_pub:
            _, listing_days = elapsed_hours_and_days(listing_pub, end_ref)

        acq_cost = int(row[16]) if row[16] is not None else None
        prep_cost = int(row[17])
        hold_daily = int(row[18])
        hold_acc = int(round(consolidated_d * hold_daily))
        asking_price = int(row[19]) if row[19] is not None else None

        if not can_view_finance:
            acq_cost = None
            prep_cost = None  # type: ignore[assignment]
            hold_daily = None  # type: ignore[assignment]
            hold_acc = None  # type: ignore[assignment]

        cat_val = str(row[7])
        stock_cat: StockCategory = (
            cat_val
            if cat_val in ("owned", "consigned", "intermediated", "shared", "virtual")
            else "owned"
        )
        st_val = str(row[9])
        stock_st: StockStatus = (
            st_val
            if st_val in ("in_stock", "reserved", "sold", "returned", "withdrawn", "transferred")
            else "in_stock"
        )
        ex_val = str(row[12]) if row[12] is not None else None
        exit_rsn: ExitReason | None = (
            ex_val
            if ex_val in ("sale", "return", "withdrawal", "transfer", "other")
            else None
        )
        cc_val = str(row[20])
        curr: CurrencyCode = cc_val if cc_val in ("BRL", "PYG", "USD") else "BRL"

        return InventoryPeriodRead(
            id=period_id,
            organizationId=str(row[1]) if row[1] is not None else None,
            ownerUserId=str(row[2]),
            branchId=str(row[3]) if row[3] is not None else None,
            branchName=str(row[24]) if row[24] is not None else None,
            vehicleId=str(row[4]),
            vehicleLabel=str(row[25]),
            cycleNumber=int(row[5]),
            originCycleId=origin_cycle_id,
            stockCategory=stock_cat,
            thirdPartyAuthorizationRef=str(row[8]) if row[8] is not None else None,
            thirdPartyAuthorizationExpiresAt=str(row[23]) if row[23] is not None else None,
            stockStatus=stock_st,
            stockEntryAt=entry_iso,
            stockExitAt=exit_iso,
            exitReason=exit_rsn,
            listingId=str(row[13]) if row[13] is not None else None,
            listingPublishedAt=listing_pub,
            saleAt=str(row[15]) if row[15] is not None else None,
            elapsedHours=elapsed_h,
            elapsedDays=elapsed_d,
            consolidatedElapsedDays=consolidated_d,
            agingBucket=classify_aging_bucket(consolidated_d),
            listingActiveDays=listing_days,
            acquisitionCostMinor=acq_cost,
            prepCostMinor=prep_cost,
            holdingDailyCostMinor=hold_daily,
            holdingCostAccumulatedMinor=hold_acc,
            askingPriceMinor=asking_price,
            currencyCode=curr,
            retroactiveReason=str(row[21]) if row[21] is not None else None,
            createdAt=str(row[22]),
            updatedAt=str(row[26]),
        )

    def _query_periods(
        self,
        ctx: AccessContext,
        *,
        branch_id: str | None = None,
        stock_status: str | None = None,
        stock_category: str | None = None,
        entry_from: str | None = None,
        entry_to: str | None = None,
        exit_from: str | None = None,
        exit_to: str | None = None,
        reference_at: str | None = None,
        period_id: str | None = None,
    ) -> list[InventoryPeriodRead]:
        ref_iso = normalize_utc_iso(reference_at) if reference_at else utc_now_iso()
        clauses: list[str] = []
        params: list[Any] = []
        if ctx.organization_id:
            clauses.append("ip.organization_id = ?")
            params.append(ctx.organization_id)
        else:
            clauses.append("ip.organization_id IS NULL AND ip.owner_user_id = ?")
            params.append(ctx.user_id)

        if ctx.scoped_branch_ids is not None:
            placeholders = ",".join("?" for _ in ctx.scoped_branch_ids)
            clauses.append(f"ip.branch_id IN ({placeholders})")
            params.extend(sorted(ctx.scoped_branch_ids))

        if branch_id:
            self._assert_branch_in_scope(ctx, branch_id)
            clauses.append("ip.branch_id = ?")
            params.append(branch_id)
        if period_id:
            clauses.append("ip.id = ?")
            params.append(period_id)
        if stock_status:
            clauses.append("ip.stock_status = ?")
            params.append(stock_status)
        if stock_category:
            clauses.append("ip.stock_category = ?")
            params.append(stock_category)
        if entry_from:
            clauses.append("ip.stock_entry_at >= ?")
            params.append(normalize_utc_iso(entry_from))
        if entry_to:
            clauses.append("ip.stock_entry_at <= ?")
            params.append(normalize_utc_iso(entry_to))
        if exit_from:
            clauses.append("ip.stock_exit_at IS NOT NULL AND ip.stock_exit_at >= ?")
            params.append(normalize_utc_iso(exit_from))
        if exit_to:
            clauses.append("ip.stock_exit_at IS NOT NULL AND ip.stock_exit_at <= ?")
            params.append(normalize_utc_iso(exit_to))

        where = "WHERE " + " AND ".join(clauses)
        rows = self.conn.execute(
            f"""
            SELECT ip.id, ip.organization_id, ip.owner_user_id, ip.branch_id, ip.vehicle_id,
                   ip.cycle_number, ip.origin_cycle_id, ip.stock_category,
                   ip.third_party_authorization_ref, ip.stock_status,
                   ip.stock_entry_at, ip.stock_exit_at, ip.exit_reason,
                   ip.listing_id, ip.listing_published_at, ip.sale_at,
                   ip.acquisition_cost_minor, ip.prep_cost_minor, ip.holding_daily_cost_minor,
                   ip.asking_price_minor, ip.currency_code, ip.retroactive_reason,
                   ip.created_at, ip.third_party_authorization_expires_at,
                   b.name,
                   ('Veículo ' || v.model_year || ' ('
                    || COALESCE(v.exterior_color, 'Padrão') || ')'),
                   ip.updated_at
            FROM inventory_periods ip
            JOIN vehicles v ON v.id = ip.vehicle_id
            LEFT JOIN branches b ON b.id = ip.branch_id
            {where}
            ORDER BY ip.stock_entry_at DESC, ip.cycle_number DESC
            """,
            tuple(params),
        ).fetchall()
        origin_map = self._load_origin_entry_map(
            [str(r[6]) for r in rows if r[6] is not None]
        )
        return [
            self._row_to_period_read(
                tuple(r),
                reference_at=ref_iso,
                can_view_finance=ctx.can_view_finance,
                origin_entry_map=origin_map,
            )
            for r in rows
        ]

    def list_periods(
        self,
        user_id: str,
        *,
        organization_id: str | None = None,
        branch_id: str | None = None,
        stock_status: str | None = None,
        stock_category: str | None = None,
        entry_from: str | None = None,
        entry_to: str | None = None,
        exit_from: str | None = None,
        exit_to: str | None = None,
        reference_at: str | None = None,
    ) -> list[InventoryPeriodRead]:
        ctx = self._resolve_context(user_id, organization_id, "inventory.view")
        return self._query_periods(
            ctx,
            branch_id=branch_id,
            stock_status=stock_status,
            stock_category=stock_category,
            entry_from=entry_from,
            entry_to=entry_to,
            exit_from=exit_from,
            exit_to=exit_to,
            reference_at=reference_at,
        )

    def create_period(
        self, user_id: str, payload: InventoryPeriodCreateRequest
    ) -> InventoryPeriodRead:
        ctx = self._resolve_context(user_id, payload.organization_id, "inventory.manage")
        self._assert_vehicle_access(ctx, payload.vehicle_id)
        if ctx.organization_id:
            if not payload.branch_id:
                raise BusinessRuleError("Selecione a filial de entrada do estoque.")
            self._assert_branch_in_scope(ctx, payload.branch_id)
        elif payload.branch_id is not None:
            raise BusinessRuleError("Estoque virtual sem organização não aceita branchId.")

        now_iso = utc_now_iso()
        entry_iso = normalize_utc_iso(payload.stock_entry_at) if payload.stock_entry_at else now_iso
        is_retroactive = (parse_utc_iso(now_iso) - parse_utc_iso(entry_iso)).total_seconds() > 86400
        if is_retroactive and (
            not payload.retroactive_reason or len(payload.retroactive_reason.strip()) < 5
        ):
            raise BusinessRuleError(
                "retroactive_reason_required: registro retroativo exige justificativa (>= 5 chars)."
            )

        if payload.stock_category in THIRD_PARTY_CATEGORIES:
            auth_ref = (payload.third_party_authorization_ref or "").strip()
            if not auth_ref:
                raise BusinessRuleError(
                    "third_party_authorization_required: estoque consignado ou de terceiros "
                    "exige autorização comprovada."
                )
            if payload.third_party_authorization_expires_at:
                exp_iso = normalize_utc_iso(payload.third_party_authorization_expires_at)
                if parse_utc_iso(exp_iso) < parse_utc_iso(entry_iso):
                    raise BusinessRuleError(
                        "third_party_authorization_expired: autorização de terceiro expirada."
                    )

        conflict = self.conn.execute(
            """
            SELECT 1 FROM inventory_periods
            WHERE vehicle_id = ?
              AND stock_exit_at IS NULL
              AND (
                (? IS NOT NULL AND organization_id = ?)
                OR (? IS NULL AND organization_id IS NULL AND owner_user_id = ?)
              )
            LIMIT 1
            """,
            (
                payload.vehicle_id,
                ctx.organization_id,
                ctx.organization_id,
                ctx.organization_id,
                ctx.user_id,
            ),
        ).fetchone()
        if conflict is not None:
            raise BusinessRuleError(
                "active_inventory_period_conflict: já existe ciclo aberto para este veículo."
            )

        cycle_row = self.conn.execute(
            """
            SELECT COALESCE(MAX(cycle_number), 0)
            FROM inventory_periods
            WHERE vehicle_id = ?
              AND ((? IS NOT NULL AND organization_id = ?) OR (? IS NULL AND owner_user_id = ?))
            """,
            (
                payload.vehicle_id,
                ctx.organization_id,
                ctx.organization_id,
                ctx.organization_id,
                ctx.user_id,
            ),
        ).fetchone()
        next_cycle = int(cycle_row[0]) + 1 if cycle_row else 1

        listing_pub_at: str | None = None
        if payload.listing_id:
            lrow = self.conn.execute(
                "SELECT published_at FROM listings WHERE id = ?",
                (payload.listing_id,),
            ).fetchone()
            if lrow is not None and lrow[0] is not None:
                listing_pub_at = str(lrow[0])

        period_id = str(uuid4())
        exp_clean = (
            normalize_utc_iso(payload.third_party_authorization_expires_at)
            if payload.third_party_authorization_expires_at
            else None
        )

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO inventory_periods (
                    id, organization_id, owner_user_id, branch_id, vehicle_id,
                    cycle_number, origin_cycle_id, stock_category,
                    third_party_authorization_ref, third_party_authorization_expires_at,
                    stock_status, stock_entry_at, stock_exit_at, exit_reason,
                    listing_id, listing_published_at, sale_at,
                    acquisition_cost_minor, prep_cost_minor, holding_daily_cost_minor,
                    asking_price_minor, currency_code, retroactive_reason,
                    created_by_user_id, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?,
                    ?, NULL, ?,
                    ?, ?,
                    'in_stock', ?, NULL, NULL,
                    ?, ?, NULL,
                    ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?
                )
                """,
                (
                    period_id,
                    ctx.organization_id,
                    ctx.user_id,
                    payload.branch_id,
                    payload.vehicle_id,
                    next_cycle,
                    payload.stock_category,
                    payload.third_party_authorization_ref.strip()
                    if payload.third_party_authorization_ref
                    else None,
                    exp_clean,
                    entry_iso,
                    payload.listing_id,
                    listing_pub_at,
                    payload.acquisition_cost_minor,
                    payload.prep_cost_minor,
                    payload.holding_daily_cost_minor,
                    payload.asking_price_minor,
                    payload.currency_code,
                    payload.retroactive_reason.strip() if payload.retroactive_reason else None,
                    ctx.user_id,
                    now_iso,
                    now_iso,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_movements (
                    id, period_id, organization_id, branch_id, vehicle_id,
                    movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
                """,
                (
                    str(uuid4()),
                    period_id,
                    ctx.organization_id,
                    payload.branch_id,
                    payload.vehicle_id,
                    "retroactive_adjustment" if is_retroactive else "entry",
                    entry_iso,
                    ctx.user_id,
                    payload.retroactive_reason.strip() if payload.retroactive_reason else "Entrada",
                    now_iso,
                ),
            )
            self._write_audit(
                actor_user_id=ctx.user_id,
                organization_id=ctx.organization_id,
                action="inventory_retroactive_entry" if is_retroactive else "inventory_entry",
                resource_type="inventory_period",
                resource_id=period_id,
                metadata={"cycleNumber": next_cycle, "category": payload.stock_category},
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        items = self._query_periods(ctx, period_id=period_id)
        return items[0]

    def _require_period(
        self, user_id: str, period_id: str, required_perm: str
    ) -> tuple[AccessContext, tuple[Any, ...]]:
        row = self.conn.execute(
            """
            SELECT id, organization_id, owner_user_id, branch_id, vehicle_id,
                   cycle_number, origin_cycle_id, stock_category,
                   third_party_authorization_ref, third_party_authorization_expires_at,
                   stock_status, stock_entry_at, stock_exit_at, exit_reason,
                   listing_id, listing_published_at, sale_at,
                   acquisition_cost_minor, prep_cost_minor, holding_daily_cost_minor,
                   asking_price_minor, currency_code
            FROM inventory_periods WHERE id = ?
            """,
            (period_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Ciclo de estoque não encontrado.")
        org_id = str(row[1]) if row[1] is not None else None
        ctx = self._resolve_context(user_id, org_id, required_perm)
        if org_id is None and str(row[2]) != user_id:
            raise PermissionDeniedError("Ciclo de estoque pertence a outro usuário.")
        self._assert_branch_in_scope(ctx, str(row[3]) if row[3] is not None else None)
        return ctx, tuple(row)

    def update_period_status(
        self, user_id: str, period_id: str, payload: InventoryStatusUpdateRequest
    ) -> InventoryPeriodRead:
        ctx, row = self._require_period(user_id, period_id, "inventory.manage")
        if row[12] is not None:
            raise BusinessRuleError(
                "Ciclo de estoque já encerrado; abra um novo ciclo para reentrada."
            )
        now = utc_now_iso()
        mov_type = "reserve" if payload.stock_status == "reserved" else "unreserve"

        def _tx() -> None:
            self.conn.execute(
                "UPDATE inventory_periods SET stock_status = ?, updated_at = ? WHERE id = ?",
                (payload.stock_status, now, period_id),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_movements (
                    id, period_id, organization_id, branch_id, vehicle_id,
                    movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
                """,
                (
                    str(uuid4()),
                    period_id,
                    ctx.organization_id,
                    row[3],
                    row[4],
                    mov_type,
                    now,
                    ctx.user_id,
                    (
                        payload.reason.strip()
                        if payload.reason
                        else f"Status -> {payload.stock_status}"
                    ),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self._query_periods(ctx, period_id=period_id)[0]

    def transfer_period(
        self, user_id: str, period_id: str, payload: InventoryTransferRequest
    ) -> InventoryTransferResponse:
        ctx, src = self._require_period(user_id, period_id, "inventory.manage")
        if ctx.organization_id is None:
            raise BusinessRuleError("Transferência entre filiais exige organização multi-filial.")
        if src[12] is not None:
            raise BusinessRuleError("Apenas ciclos em aberto podem ser transferidos.")
        if src[3] == payload.target_branch_id:
            raise BusinessRuleError("Filial de destino deve ser diferente da filial de origem.")
        target_row = self.conn.execute(
            "SELECT 1 FROM branches WHERE id = ? AND organization_id = ?",
            (payload.target_branch_id, ctx.organization_id),
        ).fetchone()
        if target_row is None:
            raise PermissionDeniedError("Filial de destino não pertence a esta organização.")

        now_iso = utc_now_iso()
        transfer_iso = normalize_utc_iso(payload.transfer_at) if payload.transfer_at else now_iso
        if parse_utc_iso(transfer_iso) < parse_utc_iso(str(src[11])):
            raise BusinessRuleError(
                "invalid_stock_dates: data da transferência não pode ser anterior à entrada."
            )

        origin_root = str(src[6]) if src[6] is not None else str(src[0])
        next_cycle = int(src[5]) + 1
        dest_id = str(uuid4())

        def _tx() -> None:
            self.conn.execute(
                """
                UPDATE inventory_periods
                SET stock_status = 'transferred', stock_exit_at = ?, exit_reason = 'transfer',
                    updated_at = ?
                WHERE id = ?
                """,
                (transfer_iso, now_iso, period_id),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_periods (
                    id, organization_id, owner_user_id, branch_id, vehicle_id,
                    cycle_number, origin_cycle_id, stock_category,
                    third_party_authorization_ref, third_party_authorization_expires_at,
                    stock_status, stock_entry_at, stock_exit_at, exit_reason,
                    listing_id, listing_published_at, sale_at,
                    acquisition_cost_minor, prep_cost_minor, holding_daily_cost_minor,
                    asking_price_minor, currency_code, retroactive_reason,
                    created_by_user_id, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?,
                    'in_stock', ?, NULL, NULL,
                    ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, NULL,
                    ?, ?, ?
                )
                """,
                (
                    dest_id,
                    ctx.organization_id,
                    src[2],
                    payload.target_branch_id,
                    src[4],
                    next_cycle,
                    origin_root,
                    src[7],
                    src[8],
                    src[9],
                    transfer_iso,
                    src[14],
                    src[15],
                    src[16],
                    src[17],
                    src[18],
                    src[19],
                    src[20],
                    src[21],
                    ctx.user_id,
                    now_iso,
                    now_iso,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_movements (
                    id, period_id, organization_id, branch_id, vehicle_id,
                    movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, 'transfer_out', ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    period_id,
                    ctx.organization_id,
                    src[3],
                    src[4],
                    transfer_iso,
                    ctx.user_id,
                    payload.reason or "Transferência para outra filial",
                    json.dumps(
                        {"targetBranchId": payload.target_branch_id, "destPeriodId": dest_id}
                    ),
                    now_iso,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_movements (
                    id, period_id, organization_id, branch_id, vehicle_id,
                    movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, 'transfer_in', ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    dest_id,
                    ctx.organization_id,
                    payload.target_branch_id,
                    src[4],
                    transfer_iso,
                    ctx.user_id,
                    payload.reason or "Recebimento por transferência interna",
                    json.dumps({"sourcePeriodId": period_id, "originCycleId": origin_root}),
                    now_iso,
                ),
            )
            self._write_audit(
                actor_user_id=ctx.user_id,
                organization_id=ctx.organization_id,
                action="inventory_branch_transfer",
                resource_type="inventory_period",
                resource_id=dest_id,
                metadata={
                    "sourcePeriodId": period_id,
                    "originCycleId": origin_root,
                    "targetBranchId": payload.target_branch_id,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        closed_origin = self._query_periods(ctx, period_id=period_id)[0]
        opened_dest = self._query_periods(ctx, period_id=dest_id)[0]
        return InventoryTransferResponse(
            closedOriginPeriod=closed_origin,
            openedDestinationPeriod=opened_dest,
        )

    def exit_period(
        self, user_id: str, period_id: str, payload: InventoryExitRequest
    ) -> InventoryPeriodRead:
        ctx, row = self._require_period(user_id, period_id, "inventory.manage")
        if row[12] is not None:
            raise BusinessRuleError("Ciclo de estoque já foi encerrado.")
        now_iso = utc_now_iso()
        exit_iso = normalize_utc_iso(payload.stock_exit_at) if payload.stock_exit_at else now_iso
        if parse_utc_iso(exit_iso) < parse_utc_iso(str(row[11])):
            raise BusinessRuleError(
                "invalid_stock_dates: data de saída não pode ser anterior à entrada em estoque."
            )
        status_by_reason = {
            "sale": "sold",
            "return": "returned",
            "withdrawal": "withdrawn",
            "other": "withdrawn",
        }
        next_status = status_by_reason[payload.exit_reason]

        def _tx() -> None:
            self.conn.execute(
                """
                UPDATE inventory_periods
                SET stock_status = ?, stock_exit_at = ?, exit_reason = ?, updated_at = ?
                WHERE id = ?
                """,
                (next_status, exit_iso, payload.exit_reason, now_iso, period_id),
            )
            self.conn.execute(
                """
                INSERT INTO inventory_movements (
                    id, period_id, organization_id, branch_id, vehicle_id,
                    movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, 'exit', ?, ?, ?, NULL, ?)
                """,
                (
                    str(uuid4()),
                    period_id,
                    ctx.organization_id,
                    row[3],
                    row[4],
                    exit_iso,
                    ctx.user_id,
                    payload.notes or f"Saída ({payload.exit_reason})",
                    now_iso,
                ),
            )
            self._write_audit(
                actor_user_id=ctx.user_id,
                organization_id=ctx.organization_id,
                action="inventory_exit",
                resource_type="inventory_period",
                resource_id=period_id,
                metadata={"exitReason": payload.exit_reason, "stockExitAt": exit_iso},
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self._query_periods(ctx, period_id=period_id)[0]

    def list_period_movements(self, user_id: str, period_id: str) -> list[InventoryMovementRead]:
        ctx, _ = self._require_period(user_id, period_id, "inventory.view")
        rows = self.conn.execute(
            """
            SELECT id, period_id, organization_id, branch_id, vehicle_id,
                   movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
            FROM inventory_movements
            WHERE period_id = ?
            ORDER BY occurred_at DESC, created_at DESC
            """,
            (period_id,),
        ).fetchall()
        out: list[InventoryMovementRead] = []
        for r in rows:
            meta = None
            if r[9]:
                try:
                    meta = json.loads(str(r[9]))
                except json.JSONDecodeError:
                    meta = None
            out.append(
                InventoryMovementRead(
                    id=str(r[0]),
                    periodId=str(r[1]),
                    organizationId=str(r[2]) if r[2] is not None else None,
                    branchId=str(r[3]) if r[3] is not None else None,
                    vehicleId=str(r[4]),
                    movementType=str(r[5]),
                    occurredAt=str(r[6]),
                    actorUserId=str(r[7]) if r[7] is not None else None,
                    reason=str(r[8]) if r[8] is not None else None,
                    metadata=meta,
                    createdAt=str(r[10]),
                )
            )
        return out

    def record_sale(self, user_id: str, payload: SalesRecordCreateRequest) -> SalesRecordRead:
        ctx = self._resolve_context(user_id, payload.organization_id, "inventory.manage")
        self._assert_vehicle_access(ctx, payload.vehicle_id)
        branch_id = payload.branch_id
        if branch_id:
            self._assert_branch_in_scope(ctx, branch_id)

        period_row: tuple[Any, ...] | None = None
        if payload.period_id:
            _, period_row = self._require_period(user_id, payload.period_id, "inventory.manage")
            if branch_id is None and period_row[3] is not None:
                branch_id = str(period_row[3])

        now_iso = utc_now_iso()
        sale_iso = normalize_utc_iso(payload.sale_at) if payload.sale_at else now_iso
        exit_iso: str | None = None
        if payload.confirm_physical_exit:
            exit_iso = (
                normalize_utc_iso(payload.stock_exit_at) if payload.stock_exit_at else sale_iso
            )
            if period_row is not None and parse_utc_iso(exit_iso) < parse_utc_iso(
                str(period_row[11])
            ):
                raise BusinessRuleError(
                    "invalid_stock_dates: saída física não pode ser anterior à entrada."
                )

        sale_id = str(uuid4())

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO sales_records (
                    id, organization_id, branch_id, owner_user_id, seller_user_id,
                    period_id, lead_id, vehicle_id, sale_at, sale_price_minor,
                    discount_minor, acquisition_cost_minor, prep_cost_minor, holding_cost_minor,
                    currency_code, physical_exit_confirmed, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sale_id,
                    ctx.organization_id,
                    branch_id,
                    ctx.user_id,
                    ctx.user_id,
                    payload.period_id,
                    payload.lead_id,
                    payload.vehicle_id,
                    sale_iso,
                    payload.sale_price_minor,
                    payload.discount_minor,
                    payload.acquisition_cost_minor,
                    payload.prep_cost_minor,
                    payload.holding_cost_minor,
                    payload.currency_code,
                    1 if payload.confirm_physical_exit else 0,
                    payload.notes.strip() if payload.notes else None,
                    now_iso,
                ),
            )
            if payload.period_id:
                if payload.confirm_physical_exit and exit_iso:
                    self.conn.execute(
                        """
                        UPDATE inventory_periods
                        SET sale_at = ?, stock_status = 'sold', stock_exit_at = ?,
                            exit_reason = 'sale', updated_at = ?
                        WHERE id = ?
                        """,
                        (sale_iso, exit_iso, now_iso, payload.period_id),
                    )
                else:
                    self.conn.execute(
                        "UPDATE inventory_periods SET sale_at = ?, updated_at = ? WHERE id = ?",
                        (sale_iso, now_iso, payload.period_id),
                    )
                self.conn.execute(
                    """
                    INSERT INTO inventory_movements (
                        id, period_id, organization_id, branch_id, vehicle_id,
                        movement_type, occurred_at, actor_user_id, reason, metadata_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, 'sale_recorded', ?, ?, ?, NULL, ?)
                    """,
                    (
                        str(uuid4()),
                        payload.period_id,
                        ctx.organization_id,
                        branch_id,
                        payload.vehicle_id,
                        sale_iso,
                        ctx.user_id,
                        "Venda declarada registrada",
                        now_iso,
                    ),
                )
            if payload.lead_id:
                self.conn.execute(
                    """
                    UPDATE crm_leads
                    SET stage = 'won', last_activity_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (now_iso, now_iso, payload.lead_id),
                )
            self._write_audit(
                actor_user_id=ctx.user_id,
                organization_id=ctx.organization_id,
                action="sale_recorded",
                resource_type="sale_record",
                resource_id=sale_id,
                metadata={
                    "periodId": payload.period_id,
                    "physicalExitConfirmed": payload.confirm_physical_exit,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        total_cost = (
            payload.acquisition_cost_minor + payload.prep_cost_minor + payload.holding_cost_minor
        )
        gross_profit = (
            (payload.sale_price_minor - total_cost) if ctx.can_view_finance else None
        )
        margin_pct = (
            round((gross_profit / payload.sale_price_minor) * 100.0, 2)
            if (gross_profit is not None and payload.sale_price_minor > 0)
            else None
        )
        return SalesRecordRead(
            id=sale_id,
            organizationId=ctx.organization_id,
            branchId=branch_id,
            periodId=payload.period_id,
            leadId=payload.lead_id,
            vehicleId=payload.vehicle_id,
            saleAt=sale_iso,
            salePriceMinor=payload.sale_price_minor,
            discountMinor=payload.discount_minor,
            grossProfitMinor=gross_profit,
            marginPct=margin_pct,
            currencyCode=payload.currency_code,
            physicalExitConfirmed=payload.confirm_physical_exit,
            createdAt=now_iso,
        )

    def get_dashboard(
        self,
        user_id: str,
        *,
        organization_id: str | None = None,
        branch_id: str | None = None,
        stock_category: str | None = None,
        exit_from: str | None = None,
        exit_to: str | None = None,
        bucket1: int = 30,
        bucket2: int = 60,
        bucket3: int = 90,
        reference_at: str | None = None,
    ) -> InventoryDashboardResponse:
        ctx = self._resolve_context(user_id, organization_id, "inventory.view")
        ref_iso = normalize_utc_iso(reference_at) if reference_at else utc_now_iso()
        periods = self._query_periods(
            ctx,
            branch_id=branch_id,
            stock_category=stock_category,
            reference_at=ref_iso,
        )
        active = [p for p in periods if p.stock_exit_at is None]
        is_consolidated = organization_id is not None and branch_id is None

        active_durations = [
            p.consolidated_elapsed_days if is_consolidated else p.elapsed_days for p in active
        ]
        active_avg, active_med = compute_mean_and_median(active_durations)

        sold_periods = [
            p for p in periods if p.stock_exit_at is not None and p.exit_reason == "sale"
        ]
        if exit_from:
            ef = normalize_utc_iso(exit_from)
            sold_periods = [p for p in sold_periods if p.stock_exit_at and p.stock_exit_at >= ef]
        if exit_to:
            et = normalize_utc_iso(exit_to)
            sold_periods = [p for p in sold_periods if p.stock_exit_at and p.stock_exit_at <= et]

        sold_durations = [
            p.consolidated_elapsed_days if is_consolidated else p.elapsed_days
            for p in sold_periods
        ]
        sold_avg, sold_med = compute_mean_and_median(sold_durations)
        other_exits_count = sum(
            1
            for p in periods
            if p.stock_exit_at is not None and p.exit_reason in ("return", "withdrawal", "other")
        )

        bucket_keys = [
            f"0-{bucket1}",
            f"{bucket1 + 1}-{bucket2}",
            f"{bucket2 + 1}-{bucket3}",
            f"{bucket3}+",
        ]
        buckets_acc: dict[str, dict[str, int]] = {
            bk: {
                "count": 0,
                "owned_count": 0,
                "consigned_count": 0,
                "owned_cap": 0,
                "consigned_cap": 0,
            }
            for bk in bucket_keys
        }
        owned_total_cap = 0
        consigned_total_cap = 0
        for item in active:
            dur = item.consolidated_elapsed_days if is_consolidated else item.elapsed_days
            bk = classify_aging_bucket(dur, bucket1, bucket2, bucket3)
            slot = buckets_acc[bk]
            slot["count"] += 1
            cap = (item.acquisition_cost_minor or item.asking_price_minor or 0) + (
                item.prep_cost_minor or 0
            )
            if item.stock_category in THIRD_PARTY_CATEGORIES:
                slot["consigned_count"] += 1
                slot["consigned_cap"] += cap
                consigned_total_cap += cap
            else:
                slot["owned_count"] += 1
                slot["owned_cap"] += cap
                owned_total_cap += cap

        aging_buckets = [
            AgingBucketRead(
                bucket=bk,
                count=buckets_acc[bk]["count"],
                ownedCount=buckets_acc[bk]["owned_count"],
                consignedCount=buckets_acc[bk]["consigned_count"],
                ownedCapitalMinor=buckets_acc[bk]["owned_cap"] if ctx.can_view_finance else None,
                consignedCapitalMinor=(
                    buckets_acc[bk]["consigned_cap"] if ctx.can_view_finance else None
                ),
            )
            for bk in bucket_keys
        ]
        oldest = sorted(
            active,
            key=lambda p: p.consolidated_elapsed_days if is_consolidated else p.elapsed_days,
            reverse=True,
        )
        low_rot = [
            p
            for p in oldest
            if (p.consolidated_elapsed_days if is_consolidated else p.elapsed_days) >= bucket2
        ]

        fin_summary = self._compute_financial_summary(
            ctx,
            branch_id=branch_id,
            owned_cap=owned_total_cap,
            consigned_cap=consigned_total_cap,
        )
        analytics = self._compute_analytics_summary(ctx, branch_id=branch_id)
        return InventoryDashboardResponse(
            referenceAt=ref_iso,
            activeCount=len(active),
            activeAverageDays=active_avg,
            activeMedianDays=active_med,
            insufficientActiveData=len(active) == 0,
            soldCount=len(sold_periods),
            soldAverageDays=sold_avg,
            soldMedianDays=sold_med,
            insufficientSoldData=len(sold_periods) == 0,
            otherExitsCount=other_exits_count,
            agingBuckets=aging_buckets,
            oldestActiveAssets=oldest[:5],
            lowRotationAlerts=low_rot[:10],
            financialSummary=fin_summary,
            analyticsSummary=analytics,
        )

    def _compute_financial_summary(
        self,
        ctx: AccessContext,
        *,
        branch_id: str | None,
        owned_cap: int,
        consigned_cap: int,
    ) -> FinancialSummaryRead:
        if not ctx.can_view_finance:
            return FinancialSummaryRead(
                accessRestricted=True,
                salesCount=0,
                declaredRevenueMinor=None,
                grossProfitMinor=None,
                averageMarginPct=None,
                averageTicketMinor=None,
                totalDiscountsMinor=None,
                ownedImmobilizedCapitalMinor=None,
                consignedImmobilizedCapitalMinor=None,
                byBranch=[],
                bySeller=[],
            )
        clauses: list[str] = []
        params: list[Any] = []
        if ctx.organization_id:
            clauses.append("sr.organization_id = ?")
            params.append(ctx.organization_id)
        else:
            clauses.append("sr.organization_id IS NULL AND sr.owner_user_id = ?")
            params.append(ctx.user_id)
        if branch_id:
            clauses.append("sr.branch_id = ?")
            params.append(branch_id)
        where = "WHERE " + " AND ".join(clauses)
        rows = self.conn.execute(
            f"""
            SELECT sr.sale_price_minor, sr.discount_minor,
                   sr.acquisition_cost_minor, sr.prep_cost_minor, sr.holding_cost_minor,
                   COALESCE(b.name, 'Virtual / Geral'),
                   COALESCE(u.name, 'Responsável')
            FROM sales_records sr
            LEFT JOIN branches b ON b.id = sr.branch_id
            LEFT JOIN user u ON u.id = sr.seller_user_id
            {where}
            """,
            tuple(params),
        ).fetchall()
        sales_count = len(rows)
        rev = sum(int(r[0]) for r in rows)
        disc = sum(int(r[1]) for r in rows)
        profit = sum(int(r[0]) - (int(r[2]) + int(r[3]) + int(r[4])) for r in rows)
        avg_margin = round((profit / rev) * 100.0, 2) if rev > 0 else None
        avg_ticket = int(round(rev / sales_count)) if sales_count > 0 else None

        by_branch_acc: dict[str, list[int]] = {}
        by_seller_acc: dict[str, list[int]] = {}
        for r in rows:
            sp = int(r[0])
            gp = sp - (int(r[2]) + int(r[3]) + int(r[4]))
            b_label = str(r[5])
            s_label = str(r[6])
            b_slot = by_branch_acc.setdefault(b_label, [0, 0, 0])
            b_slot[0] += 1
            b_slot[1] += sp
            b_slot[2] += gp
            s_slot = by_seller_acc.setdefault(s_label, [0, 0, 0])
            s_slot[0] += 1
            s_slot[1] += sp
            s_slot[2] += gp

        return FinancialSummaryRead(
            accessRestricted=False,
            salesCount=sales_count,
            declaredRevenueMinor=rev,
            grossProfitMinor=profit,
            averageMarginPct=avg_margin,
            averageTicketMinor=avg_ticket,
            totalDiscountsMinor=disc,
            ownedImmobilizedCapitalMinor=owned_cap,
            consignedImmobilizedCapitalMinor=consigned_cap,
            byBranch=[
                FinancialBreakdownItemRead(
                    label=lbl, salesCount=v[0], revenueMinor=v[1], grossProfitMinor=v[2]
                )
                for lbl, v in by_branch_acc.items()
            ],
            bySeller=[
                FinancialBreakdownItemRead(
                    label=lbl, salesCount=v[0], revenueMinor=v[1], grossProfitMinor=v[2]
                )
                for lbl, v in by_seller_acc.items()
            ],
        )

    def _compute_analytics_summary(
        self, ctx: AccessContext, *, branch_id: str | None
    ) -> AnalyticsSummaryRead:
        if ctx.organization_id:
            l_where = "l.organization_id = ?"
            l_params: tuple[Any, ...] = (ctx.organization_id,)
            s_where = "organization_id = ?"
            s_params: list[Any] = [ctx.organization_id]
            if branch_id:
                s_where += " AND branch_id = ?"
                s_params.append(branch_id)
        else:
            l_where = "l.owner_user_id = ? AND l.organization_id IS NULL"
            l_params = (ctx.user_id,)
            s_where = "seller_user_id = ?"
            s_params = [ctx.user_id]

        le_rows = self.conn.execute(
            f"""
            SELECT le.event_type, COUNT(*)
            FROM listing_events le
            JOIN listings l ON l.id = le.listing_id
            WHERE {l_where}
            GROUP BY le.event_type
            """,
            l_params,
        ).fetchall()
        le_map = {str(r[0]): int(r[1]) for r in le_rows}
        listing_views = le_map.get("view", 0)
        listing_wa = le_map.get("whatsapp_click", 0)
        listing_shares = le_map.get("share", 0)
        listing_compares = le_map.get("compare", 0)
        listing_favorites = le_map.get("favorite", 0)

        unique_row = self.conn.execute(
            f"""
            SELECT COUNT(DISTINCT COALESCE(le.actor_user_id, le.anonymous_session_id, le.visitor_fingerprint_hash))
            FROM listing_events le
            JOIN listings l ON l.id = le.listing_id
            WHERE {l_where}
              AND COALESCE(le.actor_user_id, le.anonymous_session_id, le.visitor_fingerprint_hash) IS NOT NULL
            """,
            l_params,
        ).fetchone()
        unique_visitors = int(unique_row[0]) if unique_row and unique_row[0] else 0

        se_rows = self.conn.execute(
            f"""
            SELECT event_type, COUNT(*)
            FROM store_events
            WHERE {s_where}
            GROUP BY event_type
            """,
            tuple(s_params),
        ).fetchall()
        se_map = {str(r[0]): int(r[1]) for r in se_rows}
        store_views = se_map.get("store_view", 0)
        store_wa = se_map.get("whatsapp_click", 0)
        contact_revealed = se_map.get("contact_revealed", 0)

        zero_row = self.conn.execute(
            "SELECT COUNT(*) FROM search_events WHERE is_zero_results = 1"
        ).fetchone()
        top_q_rows = self.conn.execute(
            """
            SELECT query_text, COUNT(*) AS cnt
            FROM search_events
            WHERE query_text IS NOT NULL AND TRIM(query_text) != ''
            GROUP BY query_text
            ORDER BY cnt DESC
            LIMIT 5
            """
        ).fetchall()
        ctr_pct = round((listing_wa / listing_views) * 100.0, 2) if listing_views > 0 else None
        return AnalyticsSummaryRead(
            listingViews=listing_views,
            listingWhatsappClicks=listing_wa,
            listingShares=listing_shares,
            listingCompares=listing_compares,
            listingFavorites=listing_favorites,
            uniqueVisitors=unique_visitors,
            storeViews=store_views,
            storeWhatsappClicks=store_wa,
            contactRevealed=contact_revealed,
            ctrPct=ctr_pct,
            zeroResultSearches=int(zero_row[0]) if zero_row else 0,
            topSearchQueries=[str(r[0]) for r in top_q_rows],
        )

    # --- CRM WhatsApp ---

    def list_contacts(
        self, user_id: str, *, organization_id: str | None = None
    ) -> list[CrmContactRead]:
        ctx = self._resolve_context(user_id, organization_id, "leads.view")
        if ctx.organization_id:
            rows = self.conn.execute(
                """
                SELECT id, organization_id, name, phone_e164, email, city,
                       country_code, origin_channel, created_at
                FROM crm_contacts WHERE organization_id = ?
                ORDER BY created_at DESC
                """,
                (ctx.organization_id,),
            ).fetchall()
        else:
            rows = self.conn.execute(
                """
                SELECT id, organization_id, name, phone_e164, email, city,
                       country_code, origin_channel, created_at
                FROM crm_contacts WHERE organization_id IS NULL AND owner_user_id = ?
                ORDER BY created_at DESC
                """,
                (ctx.user_id,),
            ).fetchall()
        return [
            CrmContactRead(
                id=str(r[0]),
                organizationId=str(r[1]) if r[1] is not None else None,
                name=str(r[2]),
                phoneE164=str(r[3]) if r[3] is not None else None,
                email=str(r[4]) if r[4] is not None else None,
                city=str(r[5]) if r[5] is not None else None,
                countryCode=str(r[6]),
                originChannel=str(r[7]),
                createdAt=str(r[8]),
            )
            for r in rows
        ]

    def create_contact(
        self, user_id: str, payload: CrmContactCreateRequest
    ) -> CrmContactRead:
        ctx = self._resolve_context(user_id, payload.organization_id, "leads.manage")
        contact_id = str(uuid4())
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO crm_contacts (
                    id, organization_id, owner_user_id, name, phone_e164, email,
                    city, country_code, origin_channel, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    contact_id,
                    ctx.organization_id,
                    ctx.user_id,
                    payload.name.strip(),
                    payload.phone_e164.strip() if payload.phone_e164 else None,
                    payload.email.strip() if payload.email else None,
                    payload.city.strip() if payload.city else None,
                    payload.country_code,
                    payload.origin_channel.strip(),
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return CrmContactRead(
            id=contact_id,
            organizationId=ctx.organization_id,
            name=payload.name.strip(),
            phoneE164=payload.phone_e164.strip() if payload.phone_e164 else None,
            email=payload.email.strip() if payload.email else None,
            city=payload.city.strip() if payload.city else None,
            countryCode=payload.country_code,
            originChannel=payload.origin_channel.strip(),
            createdAt=now,
        )

    def _require_lead(
        self, user_id: str, lead_id: str, required_perm: str
    ) -> tuple[AccessContext, tuple[Any, ...]]:
        row = self.conn.execute(
            """
            SELECT l.id, l.organization_id, l.branch_id, l.owner_user_id, l.contact_id,
                   l.assigned_user_id, l.vehicle_id, l.listing_id, l.stage,
                   l.budget_min_minor, l.budget_max_minor, l.currency_code,
                   l.has_trade_in, l.trade_in_notes, l.loss_reason,
                   l.whatsapp_click_count, l.last_activity_at,
                   c.name, c.phone_e164
            FROM crm_leads l
            JOIN crm_contacts c ON c.id = l.contact_id
            WHERE l.id = ?
            """,
            (lead_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Lead não encontrado.")
        org_id = str(row[1]) if row[1] is not None else None
        ctx = self._resolve_context(user_id, org_id, required_perm)
        if org_id is None and str(row[3]) != user_id:
            raise PermissionDeniedError("Lead pertence a outro usuário.")
        if row[2] is not None:
            self._assert_branch_in_scope(ctx, str(row[2]))
        return ctx, tuple(row)

    def _load_activities(self, lead_ids: list[str]) -> dict[str, list[CrmActivityRead]]:
        if not lead_ids:
            return {}
        placeholders = ",".join("?" for _ in lead_ids)
        rows = self.conn.execute(
            f"""
            SELECT id, lead_id, activity_type, summary, whatsapp_payload_text,
                   scheduled_for, completed_at, created_at
            FROM crm_activities
            WHERE lead_id IN ({placeholders})
            ORDER BY created_at DESC
            """,
            tuple(lead_ids),
        ).fetchall()
        grouped: dict[str, list[CrmActivityRead]] = {}
        for r in rows:
            lid = str(r[1])
            act_val = str(r[2])
            act_type: CrmActivityType = (
                act_val
                if act_val
                in (
                    "whatsapp_click",
                    "contact_confirmed",
                    "call",
                    "visit",
                    "test_drive",
                    "follow_up",
                    "proposal_sent",
                    "note",
                    "stage_change",
                )
                else "note"
            )
            grouped.setdefault(lid, []).append(
                CrmActivityRead(
                    id=str(r[0]),
                    leadId=lid,
                    activityType=act_type,
                    summary=str(r[3]),
                    whatsappPayloadText=str(r[4]) if r[4] is not None else None,
                    scheduledFor=str(r[5]) if r[5] is not None else None,
                    completedAt=str(r[6]) if r[6] is not None else None,
                    createdAt=str(r[7]),
                )
            )
        return grouped

    def get_crm_overview(
        self,
        user_id: str,
        *,
        organization_id: str | None = None,
        branch_id: str | None = None,
        stage: str | None = None,
    ) -> CrmOverviewResponse:
        ctx = self._resolve_context(user_id, organization_id, "leads.view")
        contacts = self.list_contacts(user_id, organization_id=organization_id)
        clauses: list[str] = []
        params: list[Any] = []
        if ctx.organization_id:
            clauses.append("l.organization_id = ?")
            params.append(ctx.organization_id)
        else:
            clauses.append("l.organization_id IS NULL AND l.owner_user_id = ?")
            params.append(ctx.user_id)
        if ctx.scoped_branch_ids is not None:
            placeholders = ",".join("?" for _ in ctx.scoped_branch_ids)
            clauses.append(f"l.branch_id IN ({placeholders})")
            params.extend(sorted(ctx.scoped_branch_ids))
        if branch_id:
            self._assert_branch_in_scope(ctx, branch_id)
            clauses.append("l.branch_id = ?")
            params.append(branch_id)
        if stage:
            clauses.append("l.stage = ?")
            params.append(stage)

        where = "WHERE " + " AND ".join(clauses)
        rows = self.conn.execute(
            f"""
            SELECT l.id, l.organization_id, l.branch_id, l.contact_id, c.name, c.phone_e164,
                   l.assigned_user_id, l.vehicle_id, l.listing_id, l.stage,
                   l.budget_min_minor, l.budget_max_minor, l.currency_code,
                   l.has_trade_in, l.trade_in_notes, l.loss_reason,
                   l.whatsapp_click_count, l.last_activity_at
            FROM crm_leads l
            JOIN crm_contacts c ON c.id = l.contact_id
            {where}
            ORDER BY l.last_activity_at DESC
            """,
            tuple(params),
        ).fetchall()
        lead_ids = [str(r[0]) for r in rows]
        acts_map = self._load_activities(lead_ids)
        funnel: dict[str, int] = {st: 0 for st in ALL_CRM_STAGES}
        leads: list[CrmLeadRead] = []
        for r in rows:
            st_val = str(r[9])
            parsed_stage: CrmStage = st_val if st_val in ALL_CRM_STAGES else "interest"
            funnel[parsed_stage] = funnel.get(parsed_stage, 0) + 1
            cc_val = str(r[12])
            curr: CurrencyCode = cc_val if cc_val in ("BRL", "PYG", "USD") else "BRL"
            leads.append(
                CrmLeadRead(
                    id=str(r[0]),
                    organizationId=str(r[1]) if r[1] is not None else None,
                    branchId=str(r[2]) if r[2] is not None else None,
                    contactId=str(r[3]),
                    contactName=str(r[4]),
                    contactPhone=str(r[5]) if r[5] is not None else None,
                    assignedUserId=str(r[6]) if r[6] is not None else None,
                    vehicleId=str(r[7]) if r[7] is not None else None,
                    listingId=str(r[8]) if r[8] is not None else None,
                    stage=parsed_stage,
                    budgetMinMinor=int(r[10]) if r[10] is not None else None,
                    budgetMaxMinor=int(r[11]) if r[11] is not None else None,
                    currencyCode=curr,
                    hasTradeIn=bool(r[13]),
                    tradeInNotes=str(r[14]) if r[14] is not None else None,
                    lossReason=str(r[15]) if r[15] is not None else None,
                    whatsappClickCount=int(r[16]),
                    lastActivityAt=str(r[17]),
                    recentActivities=acts_map.get(str(r[0]), [])[:10],
                )
            )
        return CrmOverviewResponse(
            contacts=contacts,
            leads=leads,
            funnelCounts=funnel,
            internalChatEnabled=False,
        )

    def create_lead(self, user_id: str, payload: CrmLeadCreateRequest) -> CrmLeadRead:
        ctx = self._resolve_context(user_id, payload.organization_id, "leads.manage")
        if payload.branch_id:
            self._assert_branch_in_scope(ctx, payload.branch_id)
        crow = self.conn.execute(
            "SELECT organization_id, owner_user_id FROM crm_contacts WHERE id = ?",
            (payload.contact_id,),
        ).fetchone()
        if crow is None:
            raise ResourceNotFoundError("Contato CRM não encontrado.")
        if ctx.organization_id:
            if str(crow[0]) != ctx.organization_id:
                raise PermissionDeniedError("Contato pertence a outra organização.")
        elif crow[0] is not None or str(crow[1]) != ctx.user_id:
            raise PermissionDeniedError("Contato pertence a outro usuário.")

        lead_id = str(uuid4())
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO crm_leads (
                    id, organization_id, branch_id, owner_user_id, assigned_user_id,
                    contact_id, vehicle_id, listing_id, stage, budget_min_minor,
                    budget_max_minor, currency_code, has_trade_in, trade_in_notes,
                    loss_reason, whatsapp_click_count, last_activity_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'interest', ?, ?, ?, ?, ?, NULL, 0, ?, ?, ?)
                """,
                (
                    lead_id,
                    ctx.organization_id,
                    payload.branch_id,
                    ctx.user_id,
                    payload.assigned_user_id or ctx.user_id,
                    payload.contact_id,
                    payload.vehicle_id,
                    payload.listing_id,
                    payload.budget_min_minor,
                    payload.budget_max_minor,
                    payload.currency_code,
                    1 if payload.has_trade_in else 0,
                    payload.trade_in_notes.strip() if payload.trade_in_notes else None,
                    now,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO crm_activities (
                    id, lead_id, organization_id, actor_user_id, activity_type,
                    summary, whatsapp_payload_text, scheduled_for, completed_at, created_at
                ) VALUES (
                    ?, ?, ?, ?, 'stage_change',
                    'Lead criado na etapa Interesse', NULL, NULL, ?, ?
                )
                """,
                (str(uuid4()), lead_id, ctx.organization_id, ctx.user_id, now, now),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        overview = self.get_crm_overview(user_id, organization_id=ctx.organization_id)
        for item in overview.leads:
            if item.id == lead_id:
                return item
        raise ResourceNotFoundError("Lead criado não localizado.")

    def update_lead(
        self, user_id: str, lead_id: str, payload: CrmLeadUpdateRequest
    ) -> CrmLeadRead:
        ctx, row = self._require_lead(user_id, lead_id, "leads.manage")
        if payload.stage == "lost" and (
            not payload.loss_reason or len(payload.loss_reason.strip()) < 3
        ):
            raise BusinessRuleError(
                "loss_reason_required: informe o motivo de perda ao encerrar o lead como perdido."
            )
        if payload.branch_id:
            self._assert_branch_in_scope(ctx, payload.branch_id)
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                UPDATE crm_leads
                SET stage = COALESCE(?, stage),
                    assigned_user_id = COALESCE(?, assigned_user_id),
                    branch_id = COALESCE(?, branch_id),
                    loss_reason = COALESCE(?, loss_reason),
                    last_activity_at = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.stage,
                    payload.assigned_user_id,
                    payload.branch_id,
                    payload.loss_reason.strip() if payload.loss_reason else None,
                    now,
                    now,
                    lead_id,
                ),
            )
            summary = payload.note.strip() if payload.note else (
                f"Etapa alterada para {payload.stage}" if payload.stage else "Lead atualizado"
            )
            self.conn.execute(
                """
                INSERT INTO crm_activities (
                    id, lead_id, organization_id, actor_user_id, activity_type,
                    summary, whatsapp_payload_text, scheduled_for, completed_at, created_at
                ) VALUES (?, ?, ?, ?, 'stage_change', ?, NULL, NULL, ?, ?)
                """,
                (str(uuid4()), lead_id, ctx.organization_id, ctx.user_id, summary, now, now),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        overview = self.get_crm_overview(user_id, organization_id=ctx.organization_id)
        for item in overview.leads:
            if item.id == lead_id:
                return item
        raise ResourceNotFoundError("Lead não encontrado.")

    def add_lead_activity(
        self, user_id: str, lead_id: str, payload: CrmActivityCreateRequest
    ) -> CrmActivityRead:
        ctx, _ = self._require_lead(user_id, lead_id, "leads.manage")
        act_id = str(uuid4())
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO crm_activities (
                    id, lead_id, organization_id, actor_user_id, activity_type,
                    summary, whatsapp_payload_text, scheduled_for, completed_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
                """,
                (
                    act_id,
                    lead_id,
                    ctx.organization_id,
                    ctx.user_id,
                    payload.activity_type,
                    payload.summary.strip(),
                    normalize_utc_iso(payload.scheduled_for) if payload.scheduled_for else None,
                    None if payload.scheduled_for else now,
                    now,
                ),
            )
            if payload.activity_type == "contact_confirmed":
                self.conn.execute(
                    """
                    UPDATE crm_leads
                    SET stage = CASE
                            WHEN stage = 'interest' THEN 'contact_confirmed' ELSE stage
                        END,
                        last_activity_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (now, now, lead_id),
                )
            else:
                self.conn.execute(
                    "UPDATE crm_leads SET last_activity_at = ?, updated_at = ? WHERE id = ?",
                    (now, now, lead_id),
                )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return CrmActivityRead(
            id=act_id,
            leadId=lead_id,
            activityType=payload.activity_type,
            summary=payload.summary.strip(),
            whatsappPayloadText=None,
            scheduledFor=payload.scheduled_for,
            completedAt=None if payload.scheduled_for else now,
            createdAt=now,
        )

    def record_lead_whatsapp_intent(
        self, user_id: str, lead_id: str, payload: CrmWhatsAppIntentRequest
    ) -> CrmWhatsAppIntentResponse:
        ctx, row = self._require_lead(user_id, lead_id, "leads.view")
        contact_name = str(row[17])
        raw_phone = str(row[18]) if row[18] is not None else ""
        digits = "".join(ch for ch in raw_phone if ch.isdigit())
        msg = (
            payload.message_text.strip()
            if payload.message_text and payload.message_text.strip()
            else f"Olá {contact_name}! Retornando seu contato sobre o veículo na AutoPlatform."
        )
        wa_base = f"https://wa.me/{digits}" if digits else "https://wa.me/"
        wa_url = f"{wa_base}?text={urllib.parse.quote(msg)}"
        new_count = int(row[15]) + 1
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                UPDATE crm_leads
                SET whatsapp_click_count = ?, last_activity_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_count, now, now, lead_id),
            )
            self.conn.execute(
                """
                INSERT INTO crm_activities (
                    id, lead_id, organization_id, actor_user_id, activity_type,
                    summary, whatsapp_payload_text, scheduled_for, completed_at, created_at
                ) VALUES (?, ?, ?, ?, 'whatsapp_click', ?, ?, NULL, ?, ?)
                """,
                (
                    str(uuid4()),
                    lead_id,
                    ctx.organization_id,
                    ctx.user_id,
                    (
                        "Clique no WhatsApp registrado como intenção "
                        "(etapa não alterada automaticamente)"
                    ),
                    msg,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return CrmWhatsAppIntentResponse(
            leadId=lead_id,
            whatsappUrl=wa_url,
            messageText=msg,
            whatsappClickCount=new_count,
            stageUnchangedNotice=(
                "Intenção de contato registrada; confirme manualmente o atendimento em "
                "'Contato confirmado'."
            ),
        )

    def record_store_event(
        self, actor_user_id: str | None, payload: StoreEventCreateRequest
    ) -> StoreEventRead:
        ev_id = str(uuid4())
        now = utc_now_iso()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO store_events (
                    id, organization_id, branch_id, seller_user_id, actor_user_id,
                    event_type, source_channel, country_code, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ev_id,
                    payload.organization_id,
                    payload.branch_id,
                    payload.seller_user_id,
                    actor_user_id,
                    payload.event_type,
                    payload.source_channel.strip(),
                    payload.country_code,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return StoreEventRead(id=ev_id, eventType=payload.event_type, createdAt=now)
