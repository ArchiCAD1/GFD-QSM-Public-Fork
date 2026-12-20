# Apple Intelligence pilot for GFD QSM

Use Apple Intelligence on your Mac to interpret a short request for PDF takeoff. Select an outline for area or perimeter, a segment for length, or a recognized symbol group for counting. GFD QSM reads the vector geometry and computes the result. You can preview the selection without making any change, or queue **one pending proposal** for a feature or a checked set. Nothing becomes a measured entry or bill change before review.

This is an optional source-checkout pilot, not a bundled macOS feature. It runs from Terminal. There is no Apple or GFD model API key, no cloud-model fallback, and no connection to Claude or Codex. Those clients keep using the separate [local MCP connection](../../docs/api/mcp.md). Apple receives only the short instruction text, not the selected drawing, vectors, scale, project records, or token. It classifies intent; it does not call GFD tools, choose geometry, calculate a quantity, or apply a proposal.

## 1. Check the Mac

**Acceptance target:** [macOS 27.3 Golden Gate](https://developer.apple.com/news/releases/release-20261214e), not iOS 27.3. The SDK's compatibility floor is not the same as a validated build. The pilot does not require or use Siri, Siri AI, Private Cloud Compute, or Apple's image and server-model APIs.

On an Apple silicon Mac running macOS 27 or later, turn on Apple Intelligence and allow its on-device model to finish downloading. Run the pilot with native ARM Python 3.10 or later. The pilot first checks Apple’s built-in [`fm` command](https://developer.apple.com/videos/play/wwdc2026/334/?time=176). If present, use it without an SDK virtual environment or a model key:

```bash
cd /absolute/path/to/GFD-QSM
python3 packages/apple-intelligence/gfd_qsm_apple.py status --smoke-test
```

The pilot calls Apple's on-device default and neither selects `--model pcc` nor falls back to any cloud service. The short intent is passed to a local process; do not put confidential information or a token in this text. The process does not inherit the GFD token. If the system tool is absent, the optional [Apple Python SDK](https://apple.github.io/python-apple-fm-sdk/index.html) works on supported Apple silicon with macOS 26+, native Python 3.10+, and Xcode 26+ with its agreements accepted:

```bash
python3 -m venv "$HOME/.venvs/gfd-qsm-apple"
"$HOME/.venvs/gfd-qsm-apple/bin/python" -m pip install "apple-fm-sdk==0.2.3"
"$HOME/.venvs/gfd-qsm-apple/bin/python" packages/apple-intelligence/gfd_qsm_apple.py status --smoke-test
```

`status` needs no GFD token. It reports the OS, the macOS 27.3 acceptance target and the selected on-device engine. For the built-in engine it performs one synthetic local classification; `--smoke-test` requests the same check for the SDK. If Apple’s system tool is present but unavailable or returns invalid output, the pilot refuses the operation instead of switching engines or providers. Feature discovery itself needs only Python’s standard library.

## 2. Connect to your own local app

1. Run GFD QSM on this Mac. Keep the backend on loopback. Copy the exact local MCP URL from **Settings → Local MCP** (see the [MCP setup guide](../../docs/api/mcp.md)). Use the backend port shown by your own build. Desktop launchers can assign a different port at each start.
2. Start with a short-lived read-only MCP token scoped to a synthetic project. Store it in your login Keychain as described in the [local MCP bridge instructions](../mcp-client/README.md#macos-keychain-launcher). Read tools require the project and Takeoff permissions. Do not use a tunnel, external hostname, proxy, or a remote backend.
3. Open a synthetic vector PDF page in GFD QSM. Calibrate the specific page before using area, length, or perimeter; recognized symbol counts do not need a scale. Select its project UUID, takeoff sheet UUID, and 1-based PDF page. The project and sheet are explicit, not inferred from your current open window. With the sheet open, use its IDs from the local viewer URL or the authenticated MCP `list_projects` / `list_takeoff_sheets` tools if the IDs aren't shown in the UI.

Run this example from the checkout root, substituting your actual port and UUIDs:

```bash
PYTHON=python3  # use the venv Python instead if the optional SDK is needed
PILOT=packages/apple-intelligence/gfd_qsm_apple.py
export GFD_QSM_MCP_URL='http://127.0.0.1:8080/api/v1/mcp/'
export GFD_QSM_MCP_TOKEN="$(/usr/bin/security find-generic-password -s 'GFD QSM MCP' -a 'gfd-qsm' -w)"
PROJECT='your-project-uuid'
SHEET='your-takeoff-sheet-uuid'
"$PYTHON" "$PILOT" features --project-id "$PROJECT" --document-id "$SHEET" --page 1
```

The printed features have IDs and bounding boxes in drawing coordinates. Match `L#` outlines, `S#` segments, or `C#` symbol groups to the drawing. Symbol groups are geometric matches, not device classifications; verify every marker against the legend and drawing. A scanned PDF may not return selectable geometry. If calibration is missing, the pilot refuses area or length; a document default alone does not count. Do not share JSON for client sheets outside your authorized environment.

With your read-only token still set, run a no-write preview for any selection before asking for a proposal:

```bash
"$PYTHON" "$PILOT" preview --project-id "$PROJECT" --document-id "$SHEET" --page 1 \
  --feature-id C1 --intent 'Count the symbols in this group'
unset GFD_QSM_MCP_TOKEN
```

Confirm the inferred operation, the selected IDs, and (for counts) the detected marker total. If the output doesn't match what you see in the drawing, stop.

## 3. Queue a proposal and verify the review step

Switch to a different short-lived, project-scoped token with **May propose changes** enabled for the synthetic project. Store it in a separate private Keychain item, e.g. `GFD QSM MCP Pilot Proposal`. Record the current measurement list before proposing. Substitute the feature ID you inspected for `L1`:

```bash
export GFD_QSM_MCP_TOKEN="$(/usr/bin/security find-generic-password -s 'GFD QSM MCP Pilot Proposal' -a 'gfd-qsm' -w)"
"$PYTHON" "$PILOT" propose --project-id "$PROJECT" --document-id "$SHEET" --page 1 \
  --feature-id L1 --intent 'Measure the area inside this outline'
unset GFD_QSM_MCP_TOKEN
```

For a selected segment, ask for its length. For an outline, ask for area or perimeter. For a `C#` symbol group, ask to count the symbols; the model never supplies the count. The pilot checks the total in the proposal preview against the markers returned by GFD QSM.

To package several IDs from the **same page** into one pending action, use `propose-set` and repeat `--feature-id`. For example, with the authorized proposal token set:

```bash
"$PYTHON" "$PILOT" propose-set --project-id "$PROJECT" --document-id "$SHEET" --page 1 \
  --feature-id L1 --feature-id L2 --intent 'Measure the area of these outlines'
```

A set requires 2–8 unique, compatible features and one operation. Up to 500 recognizable markers can be included across selected symbol groups. There is no automatic selection or cross-sheet or mixed-operation batch. If any ID or required scale fails the check, the pilot queues nothing; otherwise it submits one action, not a sequence of partial proposals. The in-app reviewer may exclude a shape before applying. Any failure during that one action's Apply rolls back the retained shapes together. If the pilot detects a mismatch in the returned proposal, it gives the action ID and tells you to reject it, not retry or apply it.

Do not include confidential details in command-line text, which may appear in shell history. Volume is not offered because the selected feature does not establish a supported depth. Raster/scan detection, CAD, mobile, automatic selection, and BOQ changes are out of scope.

1. Save the returned action ID. Until you act, the selected sheet's measurement list should be unchanged.
2. Open **Review agent proposals** in GFD QSM. Verify the selected shape against the drawing and check the calibration, computed quantity, units, and evidence. Choose **Apply** or **Reject**. The pilot cannot do either.
3. After Apply, confirm one new measurement for each retained feature and zero for excluded features. After Reject, confirm the list stayed unchanged.
4. On a Mac running macOS 27.3, repeat with a calibrated length, area, and perimeter, an uncalibrated symbol count, and a two-feature set. Confirm no row is written before human review and that a rejected or invalid set leaves the underlying measurements unchanged. Revoke the test tokens when finished.

The pilot writes only one proposal per explicit operation and uses an idempotency key for the same selection and operation. If a call times out or you see an existing action ID, check the Review list before repeating it. The token is only sent to the explicitly named local MCP port. The pilot does not open a listening socket or follow redirects.

## Testing and limits

```bash
PYTHONPATH=packages/apple-intelligence python3 -m unittest discover -s packages/apple-intelligence/test -v
```

Linux tests cover the CLI, SDK call shape with a fake model, unsupported platform handling, loopback MCP wire format, input and authorization failures, immutable/missing calibration, area/length/count proposal routing, single-action set checks, and the absence of any Apply operation. The pilot has not been validated against Apple's on-device runtime or a packaged Mac build. Run the synthetic acceptance steps above on a supported Mac before using it on a project.

References: [Apple SDK repository](https://github.com/apple/python-apple-fm-sdk) · [Apple guided generation API](https://apple.github.io/python-apple-fm-sdk/guided_generation.html)
