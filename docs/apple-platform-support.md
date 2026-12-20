# Apple platform support

| Platform | Current status |
| --- | --- |
| Mac with Apple silicon | Optional source pilot. macOS 27.3 is the live acceptance target. It prefers the built-in on-device Apple Intelligence helper when available. A packaged GFD QSM installer has not been released or verified. |
| M2 iPad | Planned, not released. Initial scope is PDF review, Pencil-assisted calibration and takeoff, and offline drafts with manual import and export. |
| iPhone | Planned as a companion for field capture, review, and approvals, not a full takeoff workspace. |

The [Mac pilot guide](../packages/apple-intelligence/README.md) covers setup. GFD QSM calculates from verified scale and queues proposed measurements; it does not post them to the BOQ before review. Apple Intelligence is optional. Users can connect their own compatible clients through the [local MCP setup](../packages/mcp-client/README.md) instead. Live account sync and iCloud integration are not included.
