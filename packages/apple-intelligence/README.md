# Apple Intelligence pilot for GFD QSM

Use Apple Intelligence on your Mac to interpret a short measurement request for **one feature you select on a calibrated vector PDF**. GFD QSM computes the length, perimeter, or area using its own drawing geometry. The result is a **pending proposal**, not a measured entry or a bill change. Check the drawing and quantity in GFD QSM before applying it.

This is an optional source-checkout pilot, not a bundled macOS feature. It runs from Terminal. There is no Apple or GFD model API key, no cloud-model fallback, and no connection to Claude or Codex. Those clients keep using the separate [local MCP connection](../../docs/api/mcp.md). Apple receives only the short instruction text, not the selected drawing, vectors, scale, project records, or token. It classifies intent; it does not call GFD tools, choose geometry, calculate a quantity, or apply a proposal.

## 1. Check the Mac

Apple lists these prerequisites for its [Foundation Models SDK for Python](https://apple.github.io/python-apple-fm-sdk/index.html): Apple silicon, macOS 26 or later, Xcode 26 or later with the agreements accepted, and Python 3.10 or later. Turn on Apple Intelligence and allow its on-device model to finish downloading. Use native ARM Python rather than Python running through Rosetta. For this pilot, install the optional SDK only into an isolated environment:

```bash
cd /absolute/path/to/GFD-QSM
python3 -m venv "$HOME/.venvs/gfd-qsm-apple"
/bin/bash -c 'source "$HOME/.venvs/gfd-qsm-apple/bin/activate" &&
  python -m pip install "apple-fm-sdk==0.2.3"'
"$HOME/.venvs/gfd-qsm-apple/bin/python" packages/apple-intelligence/gfd_qsm_apple.py status
```

`status` needs no app token. It prints whether the on-device model is available. If unavailable, it exits with status 3 and gives a reason; it does not fall back to another provider. PDF feature discovery uses only the Python standard library and can run without the Apple SDK.

## 2. Connect to your own local app

1. Run GFD QSM on this Mac. Keep the backend on loopback. Copy the exact local MCP URL from **Settings → Local MCP** (see the [MCP setup guide](../../docs/api/mcp.md)). Use the backend port shown by your own build. Desktop launchers can assign a different port at each start.
2. Start with a short-lived read-only MCP token scoped to a synthetic project. Store it in your login Keychain as described in the [local MCP bridge instructions](../mcp-client/README.md#macos-keychain-launcher). Read tools require the project and Takeoff permissions. Do not use a tunnel, external hostname, proxy, or a remote backend.
3. Calibrate a synthetic vector PDF page in GFD QSM. Select its project UUID, takeoff sheet UUID, and 1-based PDF page. The project and sheet are explicit, not inferred from your current open window. With the sheet open, use its IDs from the local viewer URL or the authenticated MCP `list_projects` / `list_takeoff_sheets` tools if the IDs aren't shown in the UI.

Run this example from the checkout root, substituting your actual port and UUIDs:

```bash
PYTHON="$HOME/.venvs/gfd-qsm-apple/bin/python"
PILOT=packages/apple-intelligence/gfd_qsm_apple.py
export GFD_QSM_MCP_URL='http://127.0.0.1:8080/api/v1/mcp/'
export GFD_QSM_MCP_TOKEN="$(/usr/bin/security find-generic-password -s 'GFD QSM MCP' -a 'gfd-qsm' -w)"
PROJECT='your-project-uuid'
SHEET='your-takeoff-sheet-uuid'
"$PYTHON" "$PILOT" features --project-id "$PROJECT" --document-id "$SHEET" --page 1
unset GFD_QSM_MCP_TOKEN
```

The printed features have IDs and bounding boxes in drawing coordinates. Match the outline or segment to the visible drawing. If it is not obvious which feature you need, stop. A scanned/nonvector PDF may not return any selectable feature. A missing stored calibration for that specific page is reported and blocks proposals; a document default alone does not count. Do not share the JSON for client sheets outside your authorized environment.

## 3. Propose one measurement and verify the review step

Switch to a different short-lived, project-scoped token with **May propose changes** enabled for the synthetic project. Store it in a separate private Keychain item, e.g. `GFD QSM MCP Pilot Proposal`. Record the current measurement list before proposing. Substitute the feature ID you inspected for `L1`:

```bash
export GFD_QSM_MCP_TOKEN="$(/usr/bin/security find-generic-password -s 'GFD QSM MCP Pilot Proposal' -a 'gfd-qsm' -w)"
"$PYTHON" "$PILOT" propose --project-id "$PROJECT" --document-id "$SHEET" --page 1 \
  --feature-id L1 --intent 'Measure the area inside this outline'
unset GFD_QSM_MCP_TOKEN
```

For a selected segment, ask for its length; for a selected outline, you can also ask for its perimeter. Do not include any confidential details in command-line text, which may show in shell history. Volume, counts, drawings other than PDF, and selecting features automatically are out of scope. No new BOQ item or link is made.

1. Save the returned action ID. Until you act, the selected sheet's measurement list should be unchanged.
2. Open **Review agent proposals** in GFD QSM. Verify the selected shape against the drawing and check the calibration, computed quantity, units, and evidence. Choose **Apply** or **Reject**. The pilot cannot do either.
3. After Apply, confirm one new confirmed measurement with the expected result on the synthetic page. After Reject, confirm the list stayed unchanged. Revoke both test tokens when finished.

The pilot writes only one proposal per explicit operation and uses an idempotency key for the same selection and operation. If a call times out or you see an existing action ID, check the Review list before repeating it. The token is only sent to the explicitly named local MCP port. The pilot does not open a listening socket or follow redirects.

## Testing and limits

```bash
PYTHONPATH=packages/apple-intelligence python3 -m unittest discover -s packages/apple-intelligence/test -v
```

Linux tests cover the CLI, SDK call shape with a fake model, unsupported platform handling, loopback MCP wire format, input and authorization failures, immutable/missing calibration, one selected area or length, and the absence of any Apply operation. The pilot has not been validated against Apple's on-device runtime or a packaged Mac build. Run the synthetic acceptance steps above on a supported Mac before using it on a project.

References: [Apple SDK repository](https://github.com/apple/python-apple-fm-sdk) · [Apple guided generation API](https://apple.github.io/python-apple-fm-sdk/guided_generation.html)
