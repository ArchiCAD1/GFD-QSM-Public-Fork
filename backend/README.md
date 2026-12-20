# GFD QSM backend development

GFD QSM is evaluated from this source checkout. It is not published on PyPI. The upstream package is not a GFD QSM install. For the full local stack, follow the [developer guide](../DEVELOPING.md). For setup issues, see [installation troubleshooting](../docs/INSTALL_TROUBLESHOOTING.md).

Run the backend in a Python virtual environment that you control. The `gfd-qsm` CLI is the branded entry point when installed from the source version that defines it. The legacy `openconstructionerp` entry point remains a compatibility alias, not a package download instruction.

## Development

The backend is a Python 3.12+ FastAPI application (Pydantic v2, async SQLAlchemy). PostgreSQL is the only supported database. For local development an embedded PostgreSQL (pixeltable-pgserver) runs in-process, so there is no Docker and no separate database server to install for a basic run. SQLite is not supported and was removed in v6.6.0. Leave `DATABASE_URL` unset to use the embedded server, or set it to point at an external PostgreSQL.

### Set up

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
```

### Run the dev server

The simplest way is the CLI, which starts the embedded database, seeds demo data, and serves the API together with the built UI:

```bash
gfd-qsm serve --port 8080
```

To run just the API with autoreload against the app factory:

```bash
uvicorn app.main:create_app --factory --reload --port 8000
```

Interactive API docs are then at http://localhost:8000/api/docs and the raw OpenAPI schema at http://localhost:8000/api/openapi.json. See the [HTTP API guide](../docs/api/README.md).

### Tests

```bash
cd backend
pytest                    # whole suite
pytest tests/unit         # unit tests only
pytest -k boq             # a subset by keyword
```

Tests run with pytest and pytest-asyncio (`asyncio_mode = auto`). The suite runs serially against one PostgreSQL database that the test harness provisions when the tests load.

### Formatting and linting

Code style is enforced with ruff (line length 120, target `py312`). Format and lint before committing:

```bash
ruff format .
ruff check .
```

The lint rule set is `E, F, W, I, N, UP, B, A, C4, PT, RET, SIM`. The exact configuration lives in `backend/pyproject.toml`.

## Links

- [GFD QSM source](https://github.com/ArchiCAD1/GFD-QSM)
- [Developer guide](../DEVELOPING.md)
- [Evaluation support](../SUPPORT.md)

## License

See the [upstream license](../LICENSE), [notices](../NOTICE), and [upstream attribution](../README.md#upstream-attribution).
