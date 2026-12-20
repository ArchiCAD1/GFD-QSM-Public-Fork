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
    pdf.save()
    sheet.file_path = str(pdf_path)
    sheet.page_scales = {"byPage": {"1": {"pixelsPerUnit": 100, "unitLabel": "m"}}}
    await session.flush()

    seen = []

    async def classify(intent):
        seen.append(intent)
        return "area"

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
        outline, = [x for x in page["features"] if x["kind"] == "outline"]
        result = pilot.propose(mcp, selected, outline["id"], "Measure the area of this outline")
        again = pilot.propose(mcp, selected, outline["id"], "Measure the area of this outline")
        return result, again

    try:
        for _ in range(100):
            if server.started:
                break
            if task.done():
                await task
            await asyncio.sleep(0.01)
        assert server.started
        first, replay = await asyncio.to_thread(run_pilot)
    finally:
        server.should_exit = True
        await asyncio.wait_for(task, timeout=5)
        endpoint.close()

    assert seen == ["Measure the area of this outline"] * 2
    assert first["status"] == "proposed"
    assert replay["action_id"] == first["action_id"] and replay["replayed"] is True
    assert (await session.execute(select(func.count(TakeoffMeasurement.id)))).scalar_one() == 0
    rows = (
        await session.execute(select(ChatAction).where(ChatAction.source == "mcp"))
    ).scalars().all()
    assert len(rows) == 1 and rows[0].status == "proposed"
    assert rows[0].payload["shapes"][0]["value"] == 50
