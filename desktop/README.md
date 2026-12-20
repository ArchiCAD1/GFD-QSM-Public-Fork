# GFD QSM desktop development

Build GFD QSM from this checkout. **No GFD QSM installer is published.** This page describes developer builds, not an authorized package download or a tested upgrade path. Start with the [developer guide](../DEVELOPING.md) and use [installation help](../docs/INSTALL_TROUBLESHOOTING.md) for build and startup issues.

## How it fits together

The native window is a Tauri v2 application (`src-tauri/`). On launch it picks a free local port, spawns the backend as a sidecar process, shows a branded splash screen while it waits for `/api/health` to come up, then navigates the webview to the running app. When the window closes, the sidecar is shut down with it.

The backend sidecar is a single self-contained executable produced by PyInstaller from `pyinstaller.spec`. It is the same FastAPI backend that runs everywhere else, frozen together with the built frontend, the data catalog, and the embedded PostgreSQL binaries. On first start the sidecar boots its own PostgreSQL cluster (via pixeltable-pgserver, no external Postgres needed) and serves the app over HTTP on the local port that Tauri assigns. All data lives locally under the user's home directory.

So a finished installer contains two things stitched together: the Tauri shell and the PyInstaller sidecar. Building it is a two-step process, sidecar first, then the Tauri bundle.

## Prerequisites

You need three toolchains on the build machine.

Rust stable with Cargo, plus the Tauri CLI. Install the same version the release workflow pins, `cargo install tauri-cli --version 2.11.4 --locked`, and keep the two in step whenever either moves. The version matters beyond reproducibility: the installer's own message translations ship inside the CLI rather than in this repository, so a different CLI produces an installer that speaks a different set of languages. The pin lives in `TAURI_CLI_VERSION` in `.github/workflows/desktop-release.yml`.

Node.js (the workflow uses Node 24) for building the React frontend. The frontend is built and shipped inside the sidecar.

Python 3.12 for building the sidecar with PyInstaller. Install the backend in editable mode first so all runtime dependencies are present: from `backend/`, run `pip install -e ".[dev]"`.

On Linux you also need the WebKitGTK and tray dependencies before the Tauri build: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, and `librsvg2-dev`.

## Step 1: build the backend sidecar

Run the helper script from the repository root. It builds the frontend, runs PyInstaller against `pyinstaller.spec`, and copies the resulting binary into `src-tauri/binaries/` with the exact name Tauri expects.

```bash
./desktop/build-sidecar.sh
```

The script detects your platform's Rust target triple automatically. You can also pass one explicitly:

```bash
./desktop/build-sidecar.sh x86_64-pc-windows-msvc
```

The supported target triples are `x86_64-pc-windows-msvc` (Windows), `x86_64-apple-darwin` and `aarch64-apple-darwin` (macOS Intel and Apple Silicon), and `x86_64-unknown-linux-gnu` (Linux).

Tauri requires the sidecar to be named with the target triple appended, for example `openconstructionerp-server-x86_64-pc-windows-msvc.exe` on Windows or `openconstructionerp-server-aarch64-apple-darwin` on Apple Silicon. The script handles that naming and the `.exe` extension on Windows, and drops the file in `desktop/src-tauri/binaries/`. That path matches the `externalBin` entry in `tauri.conf.json`.

A few notes on what the spec does, so the output is correct. It freezes `backend/app/cli.py` as the entry point into a single self-contained build, with all backend modules auto-discovered as hidden imports. It explicitly keeps `asyncpg`, `psycopg2`, and `pixeltable_pgserver` because SQLAlchemy chooses its driver from the database URL at runtime, so PyInstaller's static analysis would otherwise miss them and the frozen sidecar could not reach its own database. A local hook under `desktop/hooks/` collects the embedded PostgreSQL binaries (postgres, initdb, pg_ctl, and the runtime libraries) so the cluster can actually start. The build ships `pyproject.toml` next to the bundled app so the sidecar reports the real product version rather than whatever happens to be pip-installed on the build machine. Heavy unused stacks like Torch, TensorFlow, SciPy, Matplotlib, and the Qt bindings are excluded to keep the binary lean, while numpy, pandas, openpyxl, and pyarrow stay in because the cost-database import path needs them.

## Step 2: build the Tauri installer

With the sidecar in place, build the platform installer from this folder:

```bash
cd desktop
cargo tauri build
```

Tauri reads `src-tauri/tauri.conf.json`, packages the shell together with the sidecar, and produces the native installer for the platform you are on. Outputs land under `src-tauri/target/release/bundle/`. The exact subfolder depends on the platform: NSIS `.exe` on Windows, `.dmg` on macOS, and both `.deb` and `.AppImage` on Linux.

The configured installer platforms and artifact types are packaging targets, not verified GFD QSM releases. Run a target-platform smoke test before handing a local artifact to anyone.

## Release and signing status

Keep release publishing disabled for evaluation. Do not tag or distribute a build until the GFD QSM workflow, artifact names, appropriate platform signing, clean startup and a save/reopen smoke test are verified. The inherited signing and packaging recipes are engineering reference only and do not imply that GFD QSM has certificates, a notarized bundle, or an active update feed.

The internal sidecar filename remains a packaging compatibility identifier. It is not the name shown to users.

## Layout

```
desktop/
  build-sidecar.sh        Builds the frontend and the PyInstaller sidecar, names it for Tauri
  pyinstaller.spec        PyInstaller spec for the self-contained backend sidecar
  hooks/                  PyInstaller hook that collects the embedded PostgreSQL binaries
  src-tauri/
    tauri.conf.json       Tauri config: product name, bundle targets, NSIS, sidecar binary
    src/main.rs           Native shell: spawns the sidecar, splash, health wait, navigate
    binaries/             Where the named sidecar binary is placed before the Tauri build
    icons/                App and installer icons
```

See [GFD QSM support](../SUPPORT.md) and the [license](../LICENSE).

## Desktop regression checks

Run the build and launcher checks on the target platform. A compile check or browser-rendered splash does not prove the packaged application opens. For a local desktop evaluation, verify the company logo, title, sidecar startup, data-path isolation, then save, close and reopen a synthetic project. Keep package publication disabled.
