"""Fail closed while public Python package publishing is on hold.

Keep the old script path so existing release checks get a clear refusal
rather than querying the upstream PyPI package or reporting a green light.
"""

from __future__ import annotations

import sys


def main() -> int:
    print(
        "GFD QSM Python publishing is on hold; no public package target is configured. "
        "No PyPI size check was run.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
