#!/usr/bin/env python3
"""Compile the kiosk's pure-Java sources with the host checks and run them.

Requires Python 3 and a JDK on PATH. No Android device, SDK or third-party packages.
Works from any cwd: paths resolve from this script and java runs in dashboard/kiosk.
Later tasks append their sources to SOURCES.
"""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

KIOSK = Path(__file__).resolve().parent
PKG = KIOSK / "src/com/wesbos/homehq"
SOURCES = [
    PKG / "TrustRoots.java",
    PKG / "Json.java",
    PKG / "HttpsFetcher.java",
    PKG / "WeatherService.java",
    PKG / "PhotoStore.java",
    PKG / "LocalApi.java",
    PKG / "NetStatus.java",
    PKG / "WifiReconnect.java",
]
TESTS = KIOSK / "test/KitchenApiTests.java"

# Not available on Android API 23 (ruling R1).
FORBIDDEN = re.compile(
    r"^\s*import\s+(?:static\s+)?"
    r"(java\.util\.function|java\.util\.stream|java\.nio\.file|java\.util\.Base64|java\.time|java\.util\.Optional)\b",
    re.MULTILINE)

bad = []
for source in SOURCES:
    if not source.exists():
        sys.exit(f"missing source: {source}")
    for match in FORBIDDEN.finditer(source.read_text(encoding="utf-8")):
        bad.append(f"{source.name}: imports {match.group(1)}")
if bad:
    sys.exit("API 23 violation in kiosk pure-Java sources:\n  " + "\n  ".join(bad))

with tempfile.TemporaryDirectory(prefix="homehq-kitchen-api-") as directory:
    out = Path(directory)
    subprocess.run(["javac", "--release", "8", "-d", str(out)]
                   + [str(p) for p in SOURCES] + [str(TESTS)],
                   check=True, timeout=120, cwd=KIOSK)
    subprocess.run(["java", "-cp", str(out), "com.wesbos.homehq.KitchenApiTests"],
                   check=True, timeout=60, cwd=KIOSK)
