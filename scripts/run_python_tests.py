#!/usr/bin/env python3
"""Run SynthID service tests without requiring an editable install."""
from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / "services" / "synthid" / "src"
env = os.environ.copy()
existing = env.get("PYTHONPATH")
env["PYTHONPATH"] = str(source) if not existing else os.pathsep.join([str(source), existing])
raise SystemExit(subprocess.call([sys.executable, "-m", "pytest", str(ROOT / "services" / "synthid" / "tests"), "-q"], env=env))
