"""The evaluation must never update from or publish an upstream package."""

import subprocess
import sys
import tomllib
from pathlib import Path

from app.core.self_upgrade import UPGRADE_DISABLED, runtime_upgrade_enabled, runtime_upgrade_refusal

BACKEND = Path(__file__).resolve().parents[2]
ROOT = BACKEND.parent


def test_gfd_cli_and_compatibility_alias_resolve_to_same_entrypoint():
    with (BACKEND / "pyproject.toml").open("rb") as handle:
        project = tomllib.load(handle)["project"]
    commands = project["scripts"]
    assert commands["gfd-qsm"] == commands["openconstructionerp"] == "app.cli:main"
    assert "ArchiCAD1/GFD-QSM" in project["urls"]["Repository"]


def test_browser_upgrade_stays_disabled_even_with_legacy_flag(monkeypatch):
    monkeypatch.setenv("ALLOW_RUNTIME_UPGRADE", "true")
    assert runtime_upgrade_enabled() is False
    assert runtime_upgrade_refusal("local@example.invalid") == UPGRADE_DISABLED


def test_cli_upgrade_refuses_before_installing_or_fetching():
    result = subprocess.run(
        [sys.executable, "-m", "app.cli", "upgrade", "--version", "21.0.0"],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=25,
        check=False,
    )
    assert result.returncode == 1
    assert "Updates are disabled for GFD QSM" in result.stdout
    assert "Installing:" not in result.stdout


def test_python_publishing_has_no_upstream_target_or_publish_step():
    workflow = (ROOT / ".github/workflows/pypi-publish.yml").read_text()
    assert "workflow_dispatch:" in workflow
    assert "pypa/gh-action-pypi-publish" not in workflow
    assert "id-token: write" not in workflow
    assert "push:" not in workflow
