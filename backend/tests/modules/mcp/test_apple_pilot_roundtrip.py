"""Real loopback MCP/DB/PDF workflow, with only Apple's device runtime replaced."""
from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path
import socket
import sys

from fastapi import FastAPI
from reportlab.pdfgen import canvas
from sqlalchemy import func, select
import uvicorn

from app.modules.erp_chat.models import ChatAction
from app.modules.takeoff.models import TakeoffMeasurement
from tests.modules.mcp.conftest import build_app, enable_mcp, issue_token, make_project, make_user
from tests.modules.mcp.test_agent_proposals import _sheet


def _load_pilot():
    source = Path(__file__).resolve().parents[4] / "packages" / "apple-intelligence" / "gfd_qsm_apple.py"
    spec = importlib.util.spec_from_file_location("gfd_qsm_apple_roundtrip", source)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


async def test_source_apple_pilot_reads_real_geometry_and_only_queues_one_proposal(session, tmp_path, monkeypatch):
    pilot = _load_pilot()
    user = await make_user(session)
    await enable_mcp(session, user.id)
    project = await make_project(session, user.id)
    token, _ = await issue_token(session, user.id, agent_role="estimator", project_ids=[project.id])
    sheet = await _sheet(session, project, user, pages=1)
    pdf_path = tmp_path / "synthetic-closed-room.pdf"
    pdf = canvas.Canvas(str(pdf_path), pagesize=(1400, 1000))
    pdf.rect(100, 100, 1000, 500, stroke=1, fill=0)
    pdf.rect(100, 650, 500, 200, stroke=1, fill=0)
    for x in (120, 160, 200, 240):
        pdf.rect(x, 900, 8, 8, stroke=1, fill=0)
    pdf.save()
    sheet.file_path = str(pdf_path)
    sheet.page_scales = {"byPage": {"1": {"pixelsPerUnit": 100, "unitLabel": "m"}}}
    await session.flush()

    seen = []

    async def classify(intent):
        seen.append(intent)
        return "count" if intent.startswith("Count") else "area"

    monkeypatch.setattr(pilot, "classify_intent", classify)
    endpoint = socket.socket()
    endpoint.bind(("127.0.0.1", 0))
    port = endpoint.getsockname()[1]
    app = FastAPI()
    app.mount("/api", build_app(session, caller_id=user.id))
    server = uvicorn.Server(
        uvicorn.Config(app, log_level="error", access_log=False, lifespan="off")
    )
    task = asyncio.create_task(server.serve(sockets=[endpoint]))

    def run_pilot():
        mcp = pilot.LocalMcp(pilot.LocalEndpoint.parse(f"http://127.0.0.1:{port}/api/v1/mcp"), token)
        mcp.initialize()
        selected = pilot.SheetSelection(str(project.id), str(sheet.id), 1)
        page = pilot._selected_page(mcp, selected)
        outlines = [x for x in page["features"] if x["kind"] == "outline"]
        group, = [x for x in page["features"] if x["kind"] == "symbols"]
        assert len(outlines) == 2
        outline = outlines[0]
        result = pilot.propose(mcp, selected, outline["id"], "Measure the area of this outline")
        again = pilot.propose(mcp, selected, outline["id"], "Measure the area of this outline")
        batch = pilot.propose(mcp, selected, [row["id"] for row in outlines], "Measure both selected room areas")
        count = pilot.propose(mcp, selected, group["id"], "Count the selected markers")
        return result, again, batch, count

    try:
        for _ in range(100):
            if server.started:
                break
            if task.done():
                await task
            await asyncio.sleep(0.01)
        assert server.started
        first, replay, batch, count = await asyncio.to_thread(run_pilot)
    finally:
        server.should_exit = True
        await asyncio.wait_for(task, timeout=5)
        endpoint.close()

    assert seen == ["Measure the area of this outline"] * 2 + ["Measure both selected room areas", "Count the selected markers"]
    assert first["status"] == "proposed"
    assert replay["action_id"] == first["action_id"] and replay["replayed"] is True
    assert (await session.execute(select(func.count(TakeoffMeasurement.id)))).scalar_one() == 0
    rows = (
        await session.execute(select(ChatAction).where(ChatAction.source == "mcp"))
    ).scalars().all()
    assert len(rows) == 3 and all(row.status == "proposed" for row in rows)
    by_id = {str(row.id): row for row in rows}
    assert by_id[first["action_id"]].payload["shapes"][0]["value"] == 50
    assert sorted(shape["value"] for shape in by_id[batch["action_id"]].payload["shapes"]) == [10, 50]
    assert count["detected_markers"] == 4
    assert sum(shape["value"] for shape in by_id[count["action_id"]].payload["shapes"]) == 4
