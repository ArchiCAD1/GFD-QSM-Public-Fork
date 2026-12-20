# GFD QSM desktop evaluation

GFD QSM has **no published desktop installer**. An upstream installer, image, or Python package does not install GFD QSM. Do not use one to evaluate the GFD QSM startup screen or branding.

## Build from source

1. Use the intended commit in [ArchiCAD1/GFD-QSM](https://github.com/ArchiCAD1/GFD-QSM).
2. On the target operating system, follow the [desktop developer guide](../../desktop/README.md) to build the frontend, backend sidecar, and Tauri bundle.
3. Test the resulting bundle with synthetic drawings and a clean evaluation profile. The launch should show the GFD company logo and the **GFD QSM** name. Record platform, build commit, signing status, startup behavior, and save/close/reopen results.
4. If the OS rejects the bundle, record the exact warning and check the [installation troubleshooting guide](../INSTALL_TROUBLESHOOTING.md). Do not bypass platform checks for an unknown package.

## Data and support

Use a separate evaluation profile. The source retains legacy internal identifiers and storage paths, and a clean upgrade or coexistence with an upstream installation has not been certified. Back up existing data before changing or removing any build. Keep client data and rates out of the public repository.

See [GFD QSM support](../../SUPPORT.md) and the [upstream credits and license](../../README.md#upstream-attribution).
