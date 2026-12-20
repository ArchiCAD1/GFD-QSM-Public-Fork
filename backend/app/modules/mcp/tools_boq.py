# DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
# Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
"""Read tools for the bill of quantities beyond ``get_boq``: one position, search, and takeoff reconciliation."""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.mcp.auth import McpPrincipal
from app.modules.mcp.registry import register_read_tool
from app.modules.mcp.tools import (
    _PROJECT_ID,
    McpTool,
    ToolError,
    ToolOutcome,
    _int_arg,
    _money,
    _schema,
    _str_arg,
    _uuid_arg,
    require_project,
)

_PERMS = ("boq.read",)
_MODS = ("oe_boq",)


def _position_row(p: Any) -> dict[str, Any]:
    meta = p.metadata_ if isinstance(getattr(p, "metadata_", None), dict) else {}
    return {
        "id": str(p.id),
        "boq_id": str(p.boq_id),
        "parent_id": str(p.parent_id) if p.parent_id else None,
        "ordinal": p.ordinal,
        "description": p.description,
        "unit": p.unit,
        "quantity": _money(p.quantity),
        "unit_rate": _money(p.unit_rate),
        "total": _money(p.total),
        "source": p.source,
        "confidence": p.confidence,
        "classification": p.classification or {},
        "origin": meta.get("origin"),
        "takeoff_measurement_id": meta.get("pdf_measurement_id"),
    }


async def _position_in_project(session: AsyncSession, project_id: Any, position_id: Any) -> tuple[Any, Any]:
    from app.modules.boq.models import BOQ, Position

    pos = await session.get(Position, position_id)
    boq = await session.get(BOQ, pos.boq_id) if pos is not None else None
    if pos is None or boq is None or boq.project_id != project_id:
        raise ToolError("position_not_found", "Position not found in this project.")
    return pos, boq


async def _get_position(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    from app.core.permissions import permission_registry
    from app.modules.erp_chat.actions.registry import module_available

    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    pos, boq = await _position_in_project(session, project_id, _uuid_arg(args, "position_id"))
    can_read_takeoff = module_available("oe_takeoff") and permission_registry.role_has_permission(
        principal.role, "takeoff.read"
    )
    linked = []
    if can_read_takeoff:
        from app.modules.takeoff.models import TakeoffMeasurement as M

        linked = (
            (
                await session.execute(
                    select(M).where(M.project_id == project_id, M.linked_boq_position_id == str(pos.id))
                )
            )
            .scalars()
            .all()
        )
    return ToolOutcome(
        data={
            "project_id": str(project_id),
            "boq": {"id": str(boq.id), "name": boq.name, "status": boq.status},
            "position": _position_row(pos),
            "linked_measurements_accessible": can_read_takeoff,
            "linked_measurements": [
                {
                    "id": str(m.id),
                    "page": m.page,
                    "group_name": m.group_name,
                    "value": _money(m.measurement_value),
                    "unit": m.measurement_unit,
                    "review_status": m.review_status,
                }
                for m in linked
            ],
        },
        summary=f"Position {pos.ordinal} in '{boq.name}', {len(linked)} linked measurement(s).",
        project_id=str(project_id),
    )


async def _search_boq(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    from app.modules.boq.models import BOQ, Position

    project_id = _uuid_arg(args, "project_id")
    query = _str_arg(args, "query", 200)
    if not query:
        raise ToolError("invalid_arguments", "'query' is required.")
    limit = _int_arg(args, "limit", 25, 1, 200)
    await require_project(session, project_id, principal)
    like = f"%{query.replace('%', '').replace('_', ' ')}%"
    stmt = (
        select(Position)
        .join(BOQ, BOQ.id == Position.boq_id)
        .where(BOQ.project_id == project_id, or_(Position.description.ilike(like), Position.ordinal.ilike(like)))
    )
    if args.get("boq_id"):
        stmt = stmt.where(Position.boq_id == _uuid_arg(args, "boq_id"))
    rows = (await session.execute(stmt.order_by(Position.ordinal).limit(limit))).scalars().all()
    items = [_position_row(p) for p in rows]
    return ToolOutcome(
        data={"project_id": str(project_id), "query": query, "positions": items},
        summary=f"{len(items)} position(s) match.",
        project_id=str(project_id),
    )


async def _get_cost_model(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    """The estimator's structured cost model, using the same rollups as the bill and its export."""
    from app.modules.boq.models import BOQ
    from app.modules.boq.service import BOQService

    project_id = _uuid_arg(args, "project_id")
    project = await require_project(session, project_id, principal)
    boq_id = _uuid_arg(args, "boq_id", required=False)
    offset = _int_arg(args, "offset", 0, 0, 1_000_000)
    limit = _int_arg(args, "limit", 50, 1, 200)
    service = BOQService(session)
    if boq_id is None:
        bills, _ = await service.list_boqs_for_project(project_id, limit=1)
        boq_id = bills[0].id if bills else None
    bill = await session.get(BOQ, boq_id) if boq_id is not None else None
    if bill is None or bill.project_id != project_id:
        raise ToolError("boq_not_found", "Bill of quantities not found in this project.")
    model = await service.get_boq_structured(bill.id)
    return ToolOutcome(
        project_id=str(project_id),
        summary="Calculated section subtotals, markups and bill totals. Parent section subtotals include their children.",
        data={
            "project_id": str(project_id),
            "boq_id": str(bill.id),
            "name": bill.name,
            "currency": project.currency,
            "direct_cost": _money(model.direct_cost),
            "net_total": _money(model.net_total),
            "grand_total": _money(model.grand_total),
            "sections_total": len(model.sections),
            "markups_total": len(model.markups),
            "offset": offset,
            "sections": [
                {
                    "id": str(section.id),
                    "parent_id": str(section.parent_id) if section.parent_id else None,
                    "ordinal": section.ordinal,
                    "description": section.description,
                    "level": section.level,
                    "subtotal": _money(section.subtotal),
                    "direct_position_count": len(section.positions),
                }
                for section in model.sections[offset : offset + limit]
            ],
            "markups": [
                {
                    "id": str(markup.id),
                    "name": markup.name,
                    "category": markup.category,
                    "type": markup.markup_type,
                    "percentage": _money(markup.percentage),
                    "amount": _money(markup.amount),
                    "is_active": markup.is_active,
                    "scope_position_id": str(markup.scope_position_id) if markup.scope_position_id else None,
                }
                for markup in model.markups[offset : offset + limit]
            ],
        },
    )


async def _list_resources(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    pos, _ = await _position_in_project(session, project_id, _uuid_arg(args, "position_id"))
    offset = _int_arg(args, "offset", 0, 0, 1_000_000)
    limit = _int_arg(args, "limit", 50, 1, 200)
    metadata = pos.metadata_ if isinstance(pos.metadata_, dict) else {}
    value = metadata.get("resources")
    rows = [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []
    fields = ("name", "description", "type", "unit", "code", "currency", "cost_item_id")
    return ToolOutcome(
        project_id=str(project_id),
        summary="Stored resource quantities and unit rates for this bill position. Quantities are per position unit.",
        data={
            "project_id": str(project_id),
            "position_id": str(pos.id),
            "position_unit": pos.unit,
            "resource_count": len(rows),
            "offset": offset,
            "resources": [
                {
                    **{key: str(row[key])[:500] for key in fields if isinstance(row.get(key), str)},
                    "quantity": _money(row.get("quantity")),
                    "unit_rate": _money(row.get("unit_rate")),
                }
                for row in rows[offset : offset + limit]
            ],
        },
    )


async def _compare(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    from app.modules.boq.models import BOQ, Position
    from app.modules.takeoff.models import TakeoffMeasurement as M
    from app.modules.takeoff.service import effective_takeoff_quantity

    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    boq_id = _uuid_arg(args, "boq_id", required=False)
    boq_stmt = select(BOQ).where(BOQ.project_id == project_id).order_by(BOQ.created_at.asc())
    if boq_id:
        boq_stmt = boq_stmt.where(BOQ.id == boq_id)
    boq = (await session.execute(boq_stmt.limit(1))).scalar_one_or_none()
    if boq is None:
        raise ToolError("boq_not_found", "Bill of quantities not found in this project.")
    positions = {
        str(p.id): p for p in (await session.execute(select(Position).where(Position.boq_id == boq.id))).scalars()
    }
    sums: dict[str, dict[str, Decimal]] = defaultdict(lambda: defaultdict(Decimal))
    if positions:
        linked = (
            await session.execute(
                select(M).where(
                    M.project_id == project_id,
                    M.review_status == "confirmed",
                    M.linked_boq_position_id.in_(list(positions)),
                )
            )
        ).scalars()
        for m in linked:
            value, unit = effective_takeoff_quantity(m)
            if value is None:
                continue
            key = str(unit or m.measurement_unit or "").strip()
            sums[m.linked_boq_position_id][key] += Decimal(str(value))
    rows = []
    for pid, measured_by_unit in sums.items():
        pos = positions[pid]
        try:
            billed = Decimal(str(pos.quantity))
        except InvalidOperation:
            continue
        single_unit = len(measured_by_unit) == 1
        unit, measured = next(iter(measured_by_unit.items())) if single_unit else ("", None)
        comparable = bool(unit and unit.casefold() == (pos.unit or "").strip().casefold())
        delta = billed - measured if comparable and measured is not None else None
        rows.append(
            {
                "position_id": pid,
                "ordinal": pos.ordinal,
                "description": pos.description,
                "bill_quantity": format(billed.normalize(), "f"),
                "bill_unit": pos.unit,
                "takeoff_quantity": format(measured.normalize(), "f") if measured is not None else None,
                "takeoff_unit": unit or None,
                "takeoff_by_unit": {k: format(v.normalize(), "f") for k, v in sorted(measured_by_unit.items())},
                "difference": format(delta.normalize(), "f") if delta is not None else None,
                "matches": delta is not None and delta == 0,
                "status": "comparable" if delta is not None else "mixed_units" if not single_unit else "unit_mismatch",
            }
        )
    rows.sort(key=lambda r: r["ordinal"])
    mismatched = sum(1 for r in rows if not r["matches"])
    return ToolOutcome(
        data={
            "project_id": str(project_id),
            "boq": {"id": str(boq.id), "name": boq.name},
            "linked": rows,
            "mismatched": mismatched,
        },
        summary=f"{len(rows)} position(s) carry takeoff quantities; {mismatched} differ from the bill.",
        project_id=str(project_id),
    )


def _tool(
    name: str,
    title: str,
    description: str,
    props: dict[str, Any],
    required: list[str],
    handler: Any,
    *keywords: str,
    permissions: tuple[str, ...] = _PERMS,
    modules: tuple[str, ...] = _MODS,
) -> None:
    register_read_tool(
        McpTool(
            name=name,
            title=title,
            description=description,
            input_schema=_schema({"project_id": _PROJECT_ID, **props}, ["project_id", *required]),
            kind="read",
            handler=handler,
            permissions=permissions,
            modules=modules,
            stage="revise",
            keywords=keywords,
        )
    )


_UUID = {"type": "string", "format": "uuid"}
_PAGINATION = {
    "offset": {"type": "integer", "minimum": 0, "maximum": 1_000_000},
    "limit": {"type": "integer", "minimum": 1, "maximum": 200},
}

_tool(
    "get_cost_model",
    "Get the bill cost model",
    "Read bill section totals and calculated markups (including tax lines), in the project currency. "
    "This is the same cost model used by the in-app estimator. Use offset and limit for the section and markup lists.",
    {"boq_id": _UUID, **_PAGINATION},
    [],
    _get_cost_model,
    "cost",
    "subtotals",
    "markup",
    "tax",
)
_tool(
    "list_boq_position_resources",
    "Read a bill position's resource build-up",
    "Read stored material, labour, equipment and other resources used in a position's unit rate. "
    "Includes resource quantities per item unit and known cost item references; no price or rate is changed.",
    {"position_id": _UUID, **_PAGINATION},
    ["position_id"],
    _list_resources,
    "rate breakdown",
    "cost build-up",
    "labor",
    "equipment",
)


_tool(
    "get_boq_position",
    "Get a bill position",
    "One position of a bill of quantities with its quantity, rate, total, origin and the takeoff measurements linked to it.",
    {"position_id": _UUID},
    ["position_id"],
    _get_position,
    "line",
    "item",
)
_tool(
    "search_boq",
    "Search bill positions",
    "Find positions by words in the description or by position number, across the project's bills.",
    {"query": {"type": "string"}, "boq_id": _UUID, "limit": {"type": "integer", "minimum": 1, "maximum": 200}},
    ["query"],
    _search_boq,
    "find",
    "lookup",
)
_tool(
    "compare_boq_with_takeoff",
    "Compare bill and takeoff",
    "For every bill position that has confirmed takeoff measurements linked to it: the bill quantity, the takeoff "
    "quantity and the difference. Use it to find positions that drifted from the drawings.",
    {"boq_id": _UUID},
    [],
    _compare,
    "reconcile",
    "difference",
    "variance",
    permissions=("boq.read", "takeoff.read"),
    modules=("oe_boq", "oe_takeoff"),
)
