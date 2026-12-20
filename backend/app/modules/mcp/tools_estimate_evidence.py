"""Project-scoped document and takeoff evidence for external estimators.

The output is read-only and derived from existing services. Feature ids come
from stored geometry, not browser state. Document retrieval is extractive and
never asks a second AI provider to process the caller's project.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.doc_assistant.schemas import SOURCE_KINDS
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
from app.modules.mcp.tools_boq import _position_in_project
from app.modules.mcp.tools_takeoff import _sheet

_UUID = {"type": "string", "format": "uuid"}
_PAGE = {"type": "integer", "minimum": 1, "maximum": 100_000}


async def _ask_documents(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    from app.modules.doc_assistant.service import DocAssistantService

    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    question = _str_arg(args, "question", 1000)
    if not question:
        raise ToolError("invalid_arguments", "'question' is required.")
    kinds = args.get("kinds", [])
    if (
        not isinstance(kinds, list)
        or len(kinds) > len(SOURCE_KINDS)
        or any(not isinstance(kind, str) or kind not in SOURCE_KINDS for kind in kinds)
    ):
        raise ToolError("invalid_arguments", "'kinds' must be an array of supported document source kinds.")
    result = await DocAssistantService(session).ask(
        project_id=project_id,
        user_id=principal.user_id,
        role=principal.role,
        question=question,
        kinds=set(kinds) or None,
        use_ai=False,
    )
    return ToolOutcome(
        project_id=str(project_id),
        summary=(
            "Extractive answer from the project's readable documents. Cite the returned source passages."
            if result["status"] == "answered"
            else "No supported answer was found. Nearby excerpts are not proof of an answer."
        ),
        data={
            "project_id": str(project_id),
            **{
                key: result[key]
                for key in (
                    "status",
                    "mode",
                    "searched_passages",
                    "answer",
                    "claims",
                    "confidence",
                    "citations",
                    "nearest",
                )
                if key in result
            },
        },
    )


async def _read_features(
    session: AsyncSession, args: dict[str, Any], principal: McpPrincipal, *, kind: Literal["pdf", "dwg"]
) -> ToolOutcome:
    from app.modules.erp_chat.context_providers import project_settings
    from app.modules.erp_chat.drawing_tools import feature_rows
    from app.modules.erp_chat.regions import read_region, whole_region

    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    if kind == "pdf":
        document_id = _uuid_arg(args, "document_id")
        doc = await _sheet(session, project_id, str(document_id))
        page = _int_arg(args, "page", 1, 1, 100_000)
        if page > max(int(doc.pages or 1), 1):
            raise ToolError("sheet_page_not_found", "Page not found in this sheet.")
    else:
        from app.modules.dwg_takeoff.models import DwgDrawing

        document_id = _uuid_arg(args, "drawing_id")
        doc = await session.get(DwgDrawing, document_id)
        if doc is None or doc.project_id != project_id:
            raise ToolError("drawing_not_found", "Drawing not found in this project.")
        page = None
    measurement_system = (await project_settings(session, project_id)).measurement_system
    read = await read_region(
        session,
        str(principal.user_id),
        whole_region(kind, document_id, page),
        system=measurement_system,
        want_image=False,
    )
    if read is None:
        raise ToolError("drawing_not_found", "Drawing or page not found or not accessible.")
    # Whole-region bounds are a search sentinel, not a measured page extent.
    # Also omit preformatted measurement summaries that lack review state.
    facts = {k: v for k, v in read.facts.items() if k not in {"region_area", "measurements_in_region"}}
    return ToolOutcome(
        project_id=str(project_id),
        summary="Features read from stored drawing geometry. Use these feature IDs with reviewed drawing proposals.",
        data={
            "project_id": str(project_id),
            "document_id": str(document_id),
            "kind": kind,
            "page": page,
            "facts": facts,
            "features": feature_rows(read.features, measurement_system),
        },
    )


async def _read_pdf(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    return await _read_features(session, args, principal, kind="pdf")


async def _read_dwg(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    return await _read_features(session, args, principal, kind="dwg")


def _finite_decimal(value: Any) -> Decimal | None:
    try:
        number = Decimal(str(value))
        return number if number.is_finite() else None
    except (InvalidOperation, ValueError):
        return None


async def _explain_quantity(session: AsyncSession, args: dict[str, Any], principal: McpPrincipal) -> ToolOutcome:
    from app.modules.erp_chat.context_providers import page_scale_of
    from app.modules.takeoff.models import TakeoffMeasurement
    from app.modules.takeoff.service import effective_takeoff_quantity

    project_id = _uuid_arg(args, "project_id")
    await require_project(session, project_id, principal)
    measurement_id = _uuid_arg(args, "measurement_id")
    measurement = await session.get(TakeoffMeasurement, measurement_id)
    if measurement is None or measurement.project_id != project_id:
        raise ToolError("measurement_not_found", "Measurement not found in this project.")
    doc = await _sheet(session, project_id, str(measurement.document_id))
    pos_id = _uuid_arg(args, "position_id", required=False)
    pos = None
    if pos_id is not None:
        pos, _ = await _position_in_project(session, project_id, pos_id)
    target = args.get("expected_value")
    expected_unit = _str_arg(args, "expected_unit", 24)
    if pos is not None and (target is not None or expected_unit is not None):
        raise ToolError("invalid_arguments", "Use a bill position or your stated quantity and unit, not both.")
    if (target is None) != (expected_unit is None):
        raise ToolError("invalid_arguments", "Give both 'expected_value' and 'expected_unit' for a stated comparison.")
    stated = _finite_decimal(target) if target is not None else None
    if target is not None and (stated is None or abs(stated) > Decimal("1e12")):
        raise ToolError(
            "invalid_arguments", "'expected_value' must be finite and no greater than 1 trillion in magnitude."
        )
    raw = _finite_decimal(measurement.measurement_value)
    measured, unit = effective_takeoff_quantity(measurement)
    measured = _finite_decimal(measured)
    comparison = _finite_decimal(pos.quantity) if pos is not None else stated
    comparison_unit = pos.unit if pos is not None else expected_unit
    same_unit = bool(unit and comparison_unit and unit.strip().casefold() == comparison_unit.strip().casefold())
    confirmed = measurement.review_status == "confirmed"
    difference = (
        measured - comparison if measured is not None and comparison is not None and same_unit and confirmed else None
    )
    return ToolOutcome(
        project_id=str(project_id),
        summary="Stored measurement and effective takeoff quantity. A difference is given only for a confirmed measurement in the same unit.",
        data={
            "project_id": str(project_id),
            "document_id": str(doc.id),
            "page": measurement.page,
            "measurement_id": str(measurement.id),
            "review_status": measurement.review_status,
            "raw_value": _money(raw),
            "raw_unit": measurement.measurement_unit,
            "effective_value": _money(measured),
            "effective_unit": unit,
            "is_deduction": bool(measurement.is_deduction),
            "page_scale": page_scale_of(doc, measurement.page),
            "measurement_scale": _money(measurement.scale_pixels_per_unit),
            "scale_source": measurement.scale_source,
            "comparison_source": "bill_position"
            if pos is not None
            else ("caller_stated" if stated is not None else None),
            "position_id": str(pos.id) if pos is not None else None,
            "comparison_value": _money(comparison),
            "comparison_unit": comparison_unit,
            "same_unit": same_unit,
            "difference": _money(difference),
        },
    )


def _read_tool(
    name: str,
    title: str,
    description: str,
    properties: dict[str, Any],
    required: list[str],
    handler: Any,
    *,
    permissions: tuple[str, ...],
    modules: tuple[str, ...],
    stage: str,
    keywords: tuple[str, ...],
) -> None:
    register_read_tool(
        McpTool(
            name=name,
            title=title,
            description=description,
            input_schema=_schema({"project_id": _PROJECT_ID, **properties}, ["project_id", *required]),
            kind="read",
            handler=handler,
            permissions=permissions,
            modules=modules,
            stage=stage,
            keywords=keywords,
        )
    )


_read_tool(
    "ask_documents",
    "Find evidence in project documents",
    "Answer from passages in authorized drawings, specifications, contract documents and project records, with citations. "
    "A not-found result is not evidence. Does not send document text to another AI provider.",
    {
        "question": {"type": "string", "maxLength": 1000},
        "kinds": {"type": "array", "items": {"type": "string", "enum": list(SOURCE_KINDS)}},
    },
    ["question"],
    _ask_documents,
    permissions=("doc_assistant.ask",),
    modules=("oe_doc_assistant",),
    stage="setup",
    keywords=("specification", "scope", "inclusions", "exclusions", "drawing note"),
)
_read_tool(
    "read_region",
    "Read numbered features of a PDF page",
    "Read bounded outlines, line segments, count groups and text stored on a PDF page, with stable feature ids for "
    "propose_draw_area, propose_draw_polyline and propose_place_counts. Only reads the whole referenced page.",
    {"document_id": _UUID, "page": _PAGE},
    ["document_id"],
    _read_pdf,
    permissions=("takeoff.read",),
    modules=("oe_takeoff",),
    stage="measure",
    keywords=("PDF vectors", "feature id", "geometry", "takeoff", "area"),
)
_read_tool(
    "read_dwg_region",
    "Read numbered features of a CAD drawing",
    "Read bounded outlines, line segments and symbol groups from the stored CAD entities of a drawing. "
    "Use the drawing as document_id in a compatible proposal; no editor screen selection is required.",
    {"drawing_id": _UUID},
    ["drawing_id"],
    _read_dwg,
    permissions=("dwg_takeoff.read",),
    modules=("oe_dwg_takeoff",),
    stage="measure",
    keywords=("CAD", "DWG", "DXF", "geometry", "takeoff", "feature id"),
)
_read_tool(
    "takeoff_explain_quantity",
    "Compare a takeoff quantity with a bill line",
    "Explain the difference between a stored PDF measurement and an optional bill position or stated expected value. "
    "Shows the raw and effective quantities and scale; only compares a confirmed measurement in the same unit.",
    {
        "measurement_id": _UUID,
        "position_id": _UUID,
        "expected_value": {"type": "number"},
        "expected_unit": {"type": "string", "maxLength": 24},
    },
    ["measurement_id"],
    _explain_quantity,
    permissions=("takeoff.read", "boq.read"),
    modules=("oe_takeoff", "oe_boq"),
    stage="measure",
    keywords=("measurement discrepancy", "quantity variance", "scale", "unit"),
)
