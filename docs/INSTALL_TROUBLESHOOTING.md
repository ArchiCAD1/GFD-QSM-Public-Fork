# GFD QSM installation and startup troubleshooting

[Deutsch](INSTALL_TROUBLESHOOTING.de.md) · [Русский](INSTALL_TROUBLESHOOTING.ru.md)

GFD QSM is built from source for evaluation. There is no published installer, Python package, or container image for this project. Upstream artifacts are not GFD QSM builds.

| Symptom | What to check |
| --- | --- |
| The build or package will not open | Record the commit, OS, architecture, and platform warning. Confirm that the bundle and its sidecar were built from the same source and that the bundle matches the target architecture. |
| The splash appears but the app never opens | Check the local launcher and sidecar logs. Record the last stage reached and determine whether the database and local health endpoint started. Do not delete or relocate the data directory to retry. |
| The CLI is missing | Activate the source checkout's virtual environment and check the entry points documented in the [backend guide](../backend/README.md). The legacy CLI alias, where present, is for compatibility. |
| The backend or frontend reports an address already in use | Identify the process on that port before stopping anything. For development, the default ports are 8000 (API) and 5173 (frontend). |
| The build pulls an unfamiliar package, image, or converter | Stop and verify the source and expected package identity. Use a source build for this evaluation. Do not treat third-party download URLs as GFD QSM release channels. |

Start with the [desktop build guide](../desktop/README.md) or [local development guide](../DEVELOPING.md). For help, use [GFD QSM support](../SUPPORT.md). Logs are local and may contain sensitive project information; review and redact before sharing privately.
