# DDC-CWICR-OE: DataDrivenConstruction - OpenConstructionERP
# Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
"""Freeze the manual, read-only Python publish hold and its local diagnostic."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = ROOT / "scripts" / "check_pypi_runway.py"
WORKFLOW = ROOT / ".github" / "workflows" / "pypi-publish.yml"


@pytest.mark.parametrize("args", [(), ("85", "40")])
def test_runway_diagnostic_exits_nonzero_without_contacting_pypi(args: tuple[str, ...]) -> None:
    script = """
import runpy
import sys

def deny_network(event, args):
    if event.startswith("socket.") or event == "subprocess.Popen":
        raise AssertionError("the release hold must not start network activity")

sys.addaudithook(deny_network)
runpy.run_path(sys.argv[1], run_name="__main__")
"""
    result = subprocess.run(
        [sys.executable, "-c", script, str(SCRIPT), *args],
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    assert result.returncode == 1
    assert not result.stdout
    assert "Python publishing is on hold" in result.stderr
    assert "No PyPI size check was run." in result.stderr
    assert "Traceback" not in result.stderr


def test_pypi_workflow_is_manual_read_only_and_cannot_upload() -> None:
    # BaseLoader keeps the key "on" as a string; SafeLoader uses YAML 1.1
    # boolean rules, unlike GitHub Actions. Pin the single inert job and step,
    # not merely a missing action name that could be replaced by another uploader.
    workflow = yaml.load(WORKFLOW.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    assert set(workflow) == {"name", "on", "permissions", "jobs"}
    assert workflow["on"] == {"workflow_dispatch": ""}
    assert workflow["permissions"] == {"contents": "read"}
    assert workflow["jobs"] == {
        "held": {
            "runs-on": "ubuntu-latest",
            "steps": [
                {
                    "name": "Confirm publishing is on hold",
                    "run": 'echo "GFD QSM has no configured public Python package target. Nothing was published."',
                },
            ],
        },
    }
