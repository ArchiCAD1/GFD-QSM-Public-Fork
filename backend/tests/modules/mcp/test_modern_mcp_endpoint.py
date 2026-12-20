"""Stateless desktop-client interoperability through the real GFD QSM router."""

from __future__ import annotations

import base64

from tests.modules.mcp.conftest import API_PREFIX, auth, build_app, enable_mcp, http_client, issue_token, make_user

MODERN = "2026-07-28"


def request(method, *, version=MODERN, params=None):
    return {
        "jsonrpc": "2.0",
        "id": "modern-1",
        "method": method,
        "params": {
            "_meta": {
                "io.modelcontextprotocol/protocolVersion": version,
                "io.modelcontextprotocol/clientCapabilities": {},
            },
            **(params or {}),
        },
    }


def headers(token, method, *, version=MODERN, name=None):
    headers = {**auth(token), "MCP-Protocol-Version": version, "Mcp-Method": method}
    if name is not None:
        headers["Mcp-Name"] = name
    return headers


async def token_for(session, *, proposing=False):
    user = await make_user(session, role="editor")
    await enable_mcp(session, user.id)
    token, _ = await issue_token(
        session, user.id, can_propose=proposing, agent_role="estimator" if proposing else "reader"
    )
    return token


async def test_discovery_and_stateless_authorized_tool_listing(session):
    reader = await token_for(session)
    estimator = await token_for(session, proposing=True)
    async with http_client(build_app(session)) as client:
        # No initialize call or session ID: each request declares its own protocol.
        listing = await client.post(
            f"{API_PREFIX}/?stages=all", json=request("tools/list"), headers=headers(reader, "tools/list")
        )
        assert listing.status_code == 200
        assert listing.headers["cache-control"] == "no-store"
        assert "mcp-session-id" not in listing.headers
        data = listing.json()["result"]
        assert data["resultType"] == "complete"
        assert data["cacheScope"] == "private" and data["ttlMs"] == 0
        names = [t["name"] for t in data["tools"]]
        assert names == sorted(names) and "get_boq" in names
        assert "takeoff_explain_quantity" in names and "propose_draw_area" not in names

        async def discover(token):
            return await client.post(
                f"{API_PREFIX}/", json=request("server/discover"), headers=headers(token, "server/discover")
            )

        discovery = await discover(reader)
        assert discovery.status_code == 200
        identity = discovery.json()["result"]
        assert identity["supportedVersions"][:2] == [MODERN, "2025-11-25"]
        assert identity["capabilities"] == {"tools": {"listChanged": False}}
        assert identity["_meta"]["io.modelcontextprotocol/serverInfo"]["name"] == "gfd-qsm"
        assert identity["ttlMs"] == 0 and identity["cacheScope"] == "private"

        proposal_listing = await client.post(
            f"{API_PREFIX}/?stages=all", json=request("tools/list"), headers=headers(estimator, "tools/list")
        )
        assert proposal_listing.status_code == 200
        assert "propose_draw_area" in [t["name"] for t in proposal_listing.json()["result"]["tools"]]


async def test_modern_header_mismatch_unknown_method_and_unsupported_version(session):
    token = await token_for(session)
    async with http_client(build_app(session)) as client:
        for h in (
            headers(token, "ping"),
            headers(token, "tools/call", name="wrong-name"),
            headers(token, "tools/call"),
        ):
            resp = await client.post(
                f"{API_PREFIX}/", json=request("tools/call", params={"name": "list_projects"}), headers=h
            )
            assert resp.status_code == 400 and resp.json()["error"]["code"] == -32020
            assert resp.json()["id"] == "modern-1"

        invalid = request("tools/list")
        invalid["params"]["_meta"].pop("io.modelcontextprotocol/clientCapabilities")
        resp = await client.post(f"{API_PREFIX}/", json=invalid, headers=headers(token, "tools/list"))
        assert resp.status_code == 400 and resp.json()["error"]["code"] == -32602

        resp = await client.post(
            f"{API_PREFIX}/",
            json=request("ping", version="2099-01-01"),
            headers=headers(token, "ping", version="2099-01-01"),
        )
        assert resp.status_code == 400 and resp.json()["error"]["code"] == -32022
        assert resp.json()["error"]["data"]["supported"][0] == MODERN

        resp = await client.post(
            f"{API_PREFIX}/", json=request("resources/list"), headers=headers(token, "resources/list")
        )
        assert resp.status_code == 404 and resp.json()["error"]["code"] == -32601

        name = "=?base64?" + base64.b64encode(b"list_projects").decode() + "?="
        resp = await client.post(
            f"{API_PREFIX}/",
            json=request("tools/call", params={"name": "list_projects"}),
            headers=headers(token, "tools/call", name=name),
        )
        assert resp.status_code == 200 and resp.json()["result"]["resultType"] == "complete"


async def test_older_initialize_keeps_legacy_response_shape(session):
    token = await token_for(session)
    async with http_client(build_app(session)) as client:
        for version in ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"):
            resp = await client.post(
                f"{API_PREFIX}/",
                json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": version}},
                headers={**auth(token), "MCP-Protocol-Version": version},
            )
            assert resp.status_code == 200
            assert resp.json()["result"]["protocolVersion"] == version
            assert "resultType" not in resp.json()["result"]
