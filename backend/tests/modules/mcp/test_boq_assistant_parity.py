"""Headless BOQ assistant parity, run entirely against synthetic or mocked data."""

from __future__ import annotations

import uuid
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.modules.erp_chat.actions.registry import all_specs
from app.modules.mcp import tools_boq, tools_estimate_evidence
from app.modules.mcp.auth import SCOPE_ACCESS, SCOPE_PROPOSE, McpPrincipal
from app.modules.mcp.grounding import untraced_numbers
from app.modules.mcp.registry import parse_stages
from app.modules.mcp.service import McpServer
from app.modules.mcp.tools import ToolError, all_tools

_PROJECT_ID = uuid.uuid4()
_BOQ_ID = uuid.uuid4()
_DOC_ID = uuid.uuid4()
_POSITION_ID = uuid.uuid4()
_MEASUREMENT_ID = uuid.uuid4()


def _principal(*, proposals: bool = True) -> McpPrincipal:
    return McpPrincipal(
        uuid.uuid4(),
        "editor",
        uuid.uuid4(),
        "test",
        (SCOPE_ACCESS, SCOPE_PROPOSE) if proposals else (SCOPE_ACCESS,),
        agent_role="estimator",
        project_scope=frozenset({_PROJECT_ID}),
        default_stages=("setup",),
    )


@pytest.mark.asyncio
async def test_all_stages_exposes_read_parity_and_only_authorized_proposals():
    async def names(proposals: bool) -> set[str]:
        server = McpServer(None, _principal(proposals=proposals), parse_stages("all"))
        return {tool["name"] for tool in (await server.tools_list({}))["tools"]}

    reads = {
        "get_boq",
        "get_cost_model",
        "list_boq_position_resources",
        "ask_documents",
        "read_region",
        "read_dwg_region",
        "takeoff_explain_quantity",
    }
    write = {spec.tool_name for spec in all_specs(available_only=True) if spec.action_type.startswith("boq.")}
    allowed = await names(proposals=True)
    assert reads | write <= allowed
    assert {"propose_add_boq_position", "propose_update_boq_position", "propose_add_position_resources"} <= write
    assert "propose_create_task" not in allowed
    assert "highlight_entities" not in allowed and "propose_ui_action" not in allowed
    assert not {"apply", "apply_proposal", "run_validation"} & allowed
    readonly = await names(proposals=False)
    assert reads <= readonly
    assert not any(tool["name"] in readonly for tool in await _declared_proposals())

    server = McpServer(None, _principal(), parse_stages(None))
    assert "get_cost_model" not in {tool["name"] for tool in (await server.tools_list({}))["tools"]}
    handshake = await server.initialize({})
    assert handshake["serverInfo"]["name"] == "gfd-qsm"
    assert handshake["serverInfo"]["title"] == "GFD QSM"


async def _declared_proposals():
    return [{"name": tool.name} for tool in all_tools() if tool.kind == "propose"]


@pytest.mark.asyncio
async def test_cost_model_returns_structured_rollup_without_rounding_or_writes(monkeypatch):
    from app.modules.boq.service import BOQService

    monkeypatch.setattr(tools_boq, "require_project", AsyncMock(return_value=SimpleNamespace(currency="JMD")))
    service = AsyncMock(
        return_value=SimpleNamespace(
            direct_cost=Decimal("123.4567"),
            net_total=Decimal("130.0071"),
            grand_total=Decimal("130.0071"),
            sections=[
                SimpleNamespace(
                    id=uuid.uuid4(),
                    parent_id=None,
                    ordinal="1",
                    description="Concrete",
                    level=0,
                    subtotal=Decimal("123.4567"),
                    positions=[object()],
                ),
            ],
            markups=[
                SimpleNamespace(
                    id=uuid.uuid4(),
                    name="Tax",
                    category="tax",
                    markup_type="percentage",
                    percentage=5.3,
                    amount=Decimal("6.5504"),
                    is_active=True,
                    scope_position_id=None,
                ),
            ],
        )
    )
    monkeypatch.setattr(BOQService, "get_boq_structured", service)
    session = SimpleNamespace(get=AsyncMock(return_value=SimpleNamespace(id=_BOQ_ID, project_id=_PROJECT_ID, name="B")))
    result = await tools_boq._get_cost_model(
        session, {"project_id": str(_PROJECT_ID), "boq_id": str(_BOQ_ID)}, _principal()
    )
    assert result.data["currency"] == "JMD"
    assert result.data["direct_cost"] == "123.4567"
    assert result.data["markups"][0]["amount"] == "6.5504"
    assert result.data["sections"][0]["subtotal"] == "123.4567"
    assert not untraced_numbers(result.summary, result.data)

    session.get.return_value = SimpleNamespace(id=_BOQ_ID, project_id=uuid.uuid4(), name="Another project")
    with pytest.raises(ToolError, match="not found in this project"):
        await tools_boq._get_cost_model(session, {"project_id": str(_PROJECT_ID), "boq_id": str(_BOQ_ID)}, _principal())
    assert service.await_count == 1


@pytest.mark.asyncio
async def test_resources_use_a_bounded_explicit_schema(monkeypatch):
    monkeypatch.setattr(tools_boq, "require_project", AsyncMock())
    monkeypatch.setattr(
        tools_boq,
        "_position_in_project",
        AsyncMock(
            return_value=(
                SimpleNamespace(
                    id=_POSITION_ID,
                    unit="m3",
                    metadata_={
                        "resources": [
                            {
                                "name": "Stone",
                                "quantity": 1.2,
                                "unit_rate": "34.5678",
                                "currency": "JMD",
                                "custom": "not output",
                            },
                            {"name": "Labour", "quantity": "2.0", "unit_rate": "20"},
                        ]
                    },
                ),
                object(),
            )
        ),
    )
    result = await tools_boq._list_resources(
        object(), {"project_id": str(_PROJECT_ID), "position_id": str(_POSITION_ID), "limit": 1}, _principal()
    )
    assert result.data["resource_count"] == 2
    assert result.data["resources"] == [
        {
            "name": "Stone",
            "currency": "JMD",
            "quantity": "1.2",
            "unit_rate": "34.5678",
        }
    ]


@pytest.mark.asyncio
async def test_document_evidence_is_extractive_and_project_scoped(monkeypatch):
    from app.modules.doc_assistant.service import DocAssistantService

    require = AsyncMock()
    monkeypatch.setattr(tools_estimate_evidence, "require_project", require)
    ask = AsyncMock(return_value={"status": "answered", "answer": "Specified thickness is 125 mm.", "citations": []})
    monkeypatch.setattr(DocAssistantService, "ask", ask)
    principal = _principal()
    result = await tools_estimate_evidence._ask_documents(
        object(), {"project_id": str(_PROJECT_ID), "question": "Thickness?", "kinds": ["specification"]}, principal
    )
    assert result.data["answer"] == "Specified thickness is 125 mm."
    assert result.project_id == str(_PROJECT_ID)
    assert ask.await_args.kwargs == {
        "project_id": _PROJECT_ID,
        "user_id": principal.user_id,
        "role": principal.role,
        "question": "Thickness?",
        "kinds": {"specification"},
        "use_ai": False,
    }
    require.side_effect = ToolError("project_not_found", "project not found")
    with pytest.raises(ToolError, match="project not found"):
        await tools_estimate_evidence._ask_documents(
            object(), {"project_id": str(_PROJECT_ID), "question": "Thickness?"}, principal
        )
    assert ask.await_count == 1


@pytest.mark.asyncio
async def test_pdf_geometry_uses_the_whole_page_ids_not_browser_state(monkeypatch):
    from app.modules.erp_chat import context_providers, drawing_tools, regions

    monkeypatch.setattr(tools_estimate_evidence, "require_project", AsyncMock())
    monkeypatch.setattr(tools_estimate_evidence, "_sheet", AsyncMock(return_value=SimpleNamespace(pages=4)))
    monkeypatch.setattr(
        context_providers, "project_settings", AsyncMock(return_value=SimpleNamespace(measurement_system="metric"))
    )
    reader = AsyncMock(return_value=SimpleNamespace(facts={"region_area": "sentinel", "calibrated": True}, features={}))
    monkeypatch.setattr(regions, "read_region", reader)
    monkeypatch.setattr(drawing_tools, "feature_rows", lambda *_: [{"id": "L1", "unit": "m2", "value": 35.7}])
    result = await tools_estimate_evidence._read_pdf(
        object(),
        {
            "project_id": str(_PROJECT_ID),
            "document_id": str(_DOC_ID),
            "page": 3,
            "_region": {"bbox": [0, 0, 50, 50], "snapshot_png": "untrusted"},
        },
        _principal(),
    )
    assert reader.await_args.args[2] == regions.whole_region("pdf", _DOC_ID, 3)
    assert reader.await_args.kwargs["want_image"] is False
    assert result.data["features"][0]["id"] == "L1"
    assert result.data["facts"] == {"calibrated": True}


@pytest.mark.asyncio
async def test_quantity_explanation_never_subtracts_incompatible_units_or_unconfirmed_measurements(monkeypatch):
    from app.modules.erp_chat import context_providers
    from app.modules.takeoff import service

    monkeypatch.setattr(tools_estimate_evidence, "require_project", AsyncMock())
    monkeypatch.setattr(tools_estimate_evidence, "_sheet", AsyncMock(return_value=SimpleNamespace(id=_DOC_ID)))
    monkeypatch.setattr(context_providers, "page_scale_of", lambda *_: None)
    monkeypatch.setattr(service, "effective_takeoff_quantity", lambda *_: (12.0, "m2"))
    measurement = SimpleNamespace(
        project_id=_PROJECT_ID,
        id=_MEASUREMENT_ID,
        document_id=_DOC_ID,
        page=2,
        review_status="confirmed",
        measurement_value=10,
        measurement_unit="m2",
        is_deduction=False,
        scale_pixels_per_unit=None,
        scale_source=None,
    )
    session = SimpleNamespace(get=AsyncMock(return_value=measurement))
    args = {"project_id": str(_PROJECT_ID), "measurement_id": str(_MEASUREMENT_ID), "expected_value": 14}
    mismatched = await tools_estimate_evidence._explain_quantity(
        session, {**args, "expected_unit": "ft2"}, _principal()
    )
    assert mismatched.data["difference"] is None
    matched = await tools_estimate_evidence._explain_quantity(session, {**args, "expected_unit": "m2"}, _principal())
    assert Decimal(matched.data["difference"]) == Decimal("-2")
    assert matched.data["comparison_source"] == "caller_stated"
    measurement.review_status = "pending"
    pending = await tools_estimate_evidence._explain_quantity(session, {**args, "expected_unit": "m2"}, _principal())
    assert pending.data["difference"] is None
