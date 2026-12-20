# Building GFD QSM from source on Linux

This is a source evaluation, not a published Linux package. Start in the GFD QSM checkout; do not install the upstream Python package or pull an upstream container as a substitute.

## Web application development

1. Set up Python 3.12 or later, Node.js/npm, and the local infrastructure described in the [developer guide](../DEVELOPING.md).
2. Use a virtual environment. On distributions that protect the system Python environment, do not install into it or override that protection.
3. From the checkout root, run `make setup`; then follow the two-terminal instructions printed by `make dev`.
4. Use the reported local frontend URL and a synthetic project. If a port is occupied, identify the process before stopping anything.


## Check a source-installed CLI

These commands are for the evaluation CLI installed into an active virtual environment [from this checkout](../backend/README.md), not for the two-terminal `make dev` stack above. Check the installed version and test the intended loopback port before starting:

```bash
gfd-qsm version
gfd-qsm doctor --host 127.0.0.1 --port 8080
```

If the checks pass, start the local backend and built UI on that port:

```bash
gfd-qsm serve --host 127.0.0.1 --port 8080
```

If port 8080 is already in use, choose a free port without stopping another application. For example, check port 9090, then launch on it if the checks pass:

```bash
gfd-qsm doctor --host 127.0.0.1 --port 9090
gfd-qsm serve --host 127.0.0.1 --port 9090
```

Use the URL printed by the local server. If you use local MCP, update the client to the new backend port.

For a local Tauri build, follow the [desktop developer guide](../desktop/README.md) for sidecar and system dependencies. For startup errors or missing commands, see [installation troubleshooting](INSTALL_TROUBLESHOOTING.md). No GFD QSM `.deb` or `.AppImage` has been released.
