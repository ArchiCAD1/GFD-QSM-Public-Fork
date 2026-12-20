import asyncio
import contextlib
import copy
import io
import json
from email.message import Message
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

import gfd_qsm_apple as pilot

PROJECT = "aa7f2a03-4457-4f6f-ae7f-867c17107a5a"
DOCUMENT = "a2f44afe-e309-4b02-b25c-e0b4f3610b27"
ACTION = "3b466c1e-9e5c-4c55-abcc-3ecb88c26bb4"
SELECTION = pilot.SheetSelection(PROJECT, DOCUMENT, 2)
SCALE = {"source": "stored on the sheet", "unit": "m", "pixels_per_unit": 12.5}
ARGS = ["--project-id", PROJECT, "--document-id", DOCUMENT, "--page", "2"]


class FakeMcp:
    def __init__(self):
        self.calls = []
        self.sheet = {**SELECTION.arguments(), "filename": "Synthetic.pdf", "scale": SCALE, "text": "never sent to Apple"}
        self.vectors = {**SELECTION.arguments(), "kind": "pdf", "facts": {"calibrated": True}, "features": [
            {"id": "L1", "kind": "outline", "bbox": [8, 12, 65, 80]},
            {"id": "S2", "kind": "segment", "bbox": [0, 40, 15, 40]},
            {"id": "T1", "kind": "text", "text": "not a proposal feature", "bbox": [2, 2, 4, 4]},
        ]}
        self.proposal = {"action_id": ACTION, "status": "proposed", "project_id": PROJECT}

    def call(self, name, args):
        self.calls.append((name, args))
        return copy.deepcopy({"get_takeoff_sheet": self.sheet, "read_region": self.vectors}.get(name, self.proposal))


class WorkflowTests(unittest.TestCase):
    def test_allowed_proposal_uses_only_server_geometry_and_one_tool(self):
        mcp = FakeMcp()
        with patch.object(pilot, "classify_intent", AsyncMock(return_value="area")) as local:
            result = pilot.propose(mcp, SELECTION, "L1", "Measure this area")
            second = pilot.propose(mcp, SELECTION, "L1", "Area again")
        self.assertEqual(result, second)
        self.assertEqual(result["action_id"], ACTION)
        self.assertEqual(result["status"], "proposed")
        self.assertEqual(local.await_args_list[0].args, ("Measure this area",))
        self.assertEqual([name for name, _ in mcp.calls[:5]], [
            "get_takeoff_sheet", "read_region", "get_takeoff_sheet", "read_region", "propose_draw_area"
        ])
        payload = mcp.calls[4][1]
        self.assertEqual(payload, mcp.calls[9][1])
        self.assertEqual(payload["feature_ids"], ["L1"])
        self.assertEqual(payload["evidence"], [{"kind": "sheet_region", "id": DOCUMENT, "page": 2, "bbox": [8, 12, 65, 80]}])
        self.assertNotIn("scale_pixels_per_unit", payload)
        self.assertNotIn("quantity", payload)
        self.assertNotIn("points", payload)
        self.assertNotIn("never sent to Apple", json.dumps(payload))

    def test_length_and_replayed_status(self):
        mcp = FakeMcp()
        mcp.proposal.update(status="rejected", replayed=True)
        with patch.object(pilot, "classify_intent", AsyncMock(return_value="length")):
            result = pilot.propose(mcp, SELECTION, "S2", "Measure the length")
        self.assertEqual(mcp.calls[-1][0], "propose_draw_polyline")
        self.assertEqual(result["status"], "rejected")
        self.assertTrue(result["replayed"])

    def test_absent_calibration_and_wrong_page_stop_before_model(self):
        for bad_result in (None, {**SCALE, "source": "guess"}, {**SCALE, "pixels_per_unit": -10}):
            with self.subTest(bad_result=bad_result):
                mcp = FakeMcp()
                mcp.sheet["scale"] = bad_result
                with patch.object(pilot, "classify_intent", AsyncMock()) as local:
                    with self.assertRaisesRegex(pilot.PilotError, "Calibrate"):
                        pilot.propose(mcp, SELECTION, "L1", "Measure this area")
                local.assert_not_awaited()
                self.assertTrue(all(not name.startswith("propose_") for name, _ in mcp.calls))
        mcp = FakeMcp()
        mcp.vectors["document_id"] = PROJECT
        with patch.object(pilot, "classify_intent", AsyncMock()) as local:
            with self.assertRaisesRegex(pilot.PilotError, "exactly the selected"):
                pilot.propose(mcp, SELECTION, "L1", "Measure this area")
        local.assert_not_awaited()

    def test_document_scale_alone_never_counts_as_page_calibration(self):
        mcp = FakeMcp()
        mcp.vectors["facts"]["calibrated"] = False
        with patch.object(pilot, "classify_intent", AsyncMock()) as local:
            with self.assertRaisesRegex(pilot.PilotError, "Calibrate"):
                pilot.propose(mcp, SELECTION, "L1", "Measure this area")
        local.assert_not_awaited()

    def test_rejects_bad_intent_missing_feature_and_incompatible_geometry(self):
        for operation, feature_id, message in [
            ("apply", "L1", "Ask for one"),
            ("area", "S2", "closed outline"),
            ("area", "L99", "unique outline"),
            ("area", "T1", "unique outline"),
        ]:
            with self.subTest(operation=operation, feature=feature_id):
                mcp = FakeMcp()
                with patch.object(pilot, "classify_intent", AsyncMock(return_value=operation)):
                    with self.assertRaisesRegex(pilot.PilotError, message):
                        pilot.propose(mcp, SELECTION, feature_id, "Measure this area")
                self.assertTrue(all(not name.startswith("propose_") for name, _ in mcp.calls))

    def test_changed_calibration_or_geometry_is_not_proposed(self):
        for changed in ("scale", "feature"):
            with self.subTest(changed=changed):
                mcp = FakeMcp()

                async def mutate(_):
                    if changed == "scale":
                        mcp.sheet["scale"] = {**SCALE, "pixels_per_unit": 20}
                    else:
                        mcp.vectors["features"][0]["bbox"][3] = 99
                    return "area"

                with patch.object(pilot, "classify_intent", mutate):
                    with self.assertRaisesRegex(pilot.PilotError, "changed"):
                        pilot.propose(mcp, SELECTION, "L1", "Measure this area")
                self.assertTrue(all(not name.startswith("propose_") for name, _ in mcp.calls))

    def test_denied_sheet_does_not_call_model_or_proposal(self):
        class Denied:
            def call(self, _name, _args):
                raise pilot.PilotError("project_not_found", "Project not found")

        with patch.object(pilot, "classify_intent", AsyncMock()) as local:
            with self.assertRaisesRegex(pilot.PilotError, "Project not found"):
                pilot.propose(Denied(), SELECTION, "L1", "Measure this area")
        local.assert_not_awaited()


class AppleModelTests(unittest.TestCase):
    def test_guided_generation_uses_documented_sdk_surface_and_only_intent(self):
        class Session:
            def __init__(self, *, model, instructions):
                self.model = model
                self.instructions = instructions

            async def respond(self, *, prompt, generating):
                self_test.assertEqual(prompt, "Find the perimeter")
                self_test.assertEqual(generating.__annotations__, {"operation": str})
                self_test.assertIs(self.model, model)
                self_test.assertIn("Classify", self.instructions)
                return SimpleNamespace(operation="length")

        self_test = self
        model = SimpleNamespace(is_available=lambda: (True, None))
        sdk = SimpleNamespace(
            SystemLanguageModel=lambda: model, generable=lambda _description: lambda cls: cls,
            guide=lambda desc, **options: self.assertEqual(options["anyOf"], ["area", "length", "unsupported"]),
            LanguageModelSession=Session,
        )
        with patch.object(pilot.platform, "system", return_value="Darwin"), patch.object(pilot.platform, "machine", return_value="arm64"), patch.object(pilot.platform, "mac_ver", return_value=("26.2", (), "")), patch.object(pilot.importlib, "import_module", return_value=sdk):
            self.assertEqual(asyncio.run(pilot.classify_intent("Find the perimeter")), "length")

    def test_unavailable_model_is_explicit_and_has_no_token_or_connection(self):
        output = io.StringIO()
        with patch.object(pilot.platform, "system", return_value="Linux"), patch.object(pilot, "LocalMcp") as mcp, contextlib.redirect_stdout(output):
            self.assertEqual(pilot.main(["status"]), 3)
        self.assertEqual(json.loads(output.getvalue())["error"], "unsupported_platform")
        mcp.assert_not_called()


class Response:
    def __init__(self, status, body=None):
        self.status = status
        self.headers = Message()
        self.headers["Content-Type"] = "application/json"
        self.raw = json.dumps(body or {}).encode()

    def read(self, _limit):
        return self.raw

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class TransportTests(unittest.TestCase):
    def test_explicit_loopback_only(self):
        self.assertEqual(pilot.LocalEndpoint.parse("http://127.0.0.1:12345/api/v1/mcp/").port, 12345)
        self.assertEqual(pilot.LocalEndpoint.parse("http://[::1]:8080").host, "::1")
        for value in ("http://localhost:8080", "http://127.0.0.1", "http://127.0.0.1:8080?x=1",
                      "http://127.0.0.1:8080@somewhere.example:8080", "https://127.0.0.1:8080",
                      "http://127.0.0.1:65536", "http://127.0.0.1:8080/admin", "http://192.168.1.1:8080"):
            with self.subTest(value=value), self.assertRaises(pilot.PilotError):
                pilot.LocalEndpoint.parse(value)

    def test_cli_through_wire_handshake_and_features_without_apple(self):
        port = 13666
        mcp = FakeMcp()
        resp = [
            Response(200, {"jsonrpc": "2.0", "id": 1, "result": {
                "serverInfo": {"name": "gfd-qsm"}, "protocolVersion": pilot.PROTOCOL_VERSION,
            }}),
            Response(202),
            Response(200, {"jsonrpc": "2.0", "id": 2, "result": {"isError": False, "structuredContent": mcp.sheet}}),
            Response(200, {"jsonrpc": "2.0", "id": 3, "result": {"isError": False, "structuredContent": mcp.vectors}}),
        ]
        with patch.dict(pilot.os.environ, {"GFD_QSM_MCP_URL": f"http://127.0.0.1:{port}", "GFD_QSM_MCP_TOKEN": "fake-token"}, clear=True), patch.object(pilot.http.client, "HTTPConnection") as conn, patch.object(pilot, "_apple_model") as sdk, contextlib.redirect_stdout(io.StringIO()) as out:
            conn.return_value.getresponse.side_effect = resp
            self.assertEqual(pilot.main(["features", *ARGS]), 0)
        self.assertEqual([f["id"] for f in json.loads(out.getvalue())["features"]], ["L1", "S2"])
        sdk.assert_not_called()
        requests = conn.return_value.request.call_args_list
        self.assertEqual(len(requests), 4)
        self.assertEqual(conn.call_args.args, ("127.0.0.1", port))
        self.assertEqual(requests[0].args, ("POST", "/api/v1/mcp/"))
        self.assertEqual(json.loads(requests[1].kwargs["body"])["method"], "notifications/initialized")
        self.assertEqual(json.loads(requests[2].kwargs["body"])["params"]["name"], "get_takeoff_sheet")
        self.assertEqual(requests[3].kwargs["headers"]["MCP-Protocol-Version"], pilot.PROTOCOL_VERSION)
        self.assertEqual(requests[0].kwargs["headers"]["Authorization"], "Bearer fake-token")
        self.assertNotIn("fake-token", out.getvalue())

    def test_redirect_is_not_followed_and_apply_never_allowed(self):
        mcp = pilot.LocalMcp(pilot.LocalEndpoint("127.0.0.1", 12345), "fake-token")
        with patch.object(pilot.http.client, "HTTPConnection") as conn:
            conn.return_value.getresponse.return_value = Response(302)
            with self.assertRaisesRegex(pilot.PilotError, "HTTP 302"):
                mcp.initialize()
            with self.assertRaisesRegex(pilot.PilotError, "only reads"):
                mcp.call("apply_proposal", {})
        self.assertEqual(conn.call_count, 1)

    def test_token_and_explicit_port_required_without_network(self):
        out = io.StringIO()
        with patch.dict(pilot.os.environ, {}, clear=True), patch.object(pilot.http.client, "HTTPConnection") as conn, contextlib.redirect_stderr(out):
            self.assertEqual(pilot.main(["features", *ARGS]), 2)
        self.assertEqual(json.loads(out.getvalue())["error"], "endpoint_required")
        conn.assert_not_called()
        with self.assertRaises(pilot.PilotError):
            pilot.LocalMcp(pilot.LocalEndpoint("127.0.0.1", 12345), "invalid\r\nheader")


if __name__ == "__main__":
    unittest.main()
