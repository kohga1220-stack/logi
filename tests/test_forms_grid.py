"""活用と文末の形の総当たり（tools/forms_grid.js）で、訳せない形が増えていないかを確かめる（docs/proposals/064）"""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="node がない")
@pytest.mark.parametrize("part", ["ja", "adj", "en"])
def test_forms_grid(part):
    run = subprocess.run(["node", "tools/forms_grid.js", part], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stdout[-3000:] + run.stderr[-1000:]
