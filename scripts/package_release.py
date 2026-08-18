#!/usr/bin/env python3
"""Create deterministic source and portable MarkProbe release archives."""
from __future__ import annotations

import gzip
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
import uuid

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
OUTPUT_DIR = ROOT.parent
SOURCE_PREFIX = f"markprobe-v{VERSION}"
PORTABLE_PREFIX = f"markprobe-portable-v{VERSION}"
RELEASE_TIME = "2026-08-18T00:00:00Z"
ZIP_TIME = (2026, 8, 18, 0, 0, 0)
TAR_MTIME = 1787011200
EXCLUDED_DIRS = {".git", "node_modules", ".next", ".venv", "__pycache__", ".pytest_cache"}
EXCLUDED_SUFFIXES = {".pyc", ".pyo"}


def run(*command: str) -> None:
    subprocess.run(command, cwd=ROOT, check=True)


def include_source(path: Path) -> bool:
    relative = path.relative_to(ROOT)
    if any(part in EXCLUDED_DIRS for part in relative.parts):
        return False
    if path.suffix in EXCLUDED_SUFFIXES:
        return False
    return path.is_file()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_release_manifest() -> None:
    manifest_path = ROOT / "RELEASE_MANIFEST.json"
    if manifest_path.exists():
        manifest_path.unlink()
    files = sorted(path for path in ROOT.rglob("*") if include_source(path))
    manifest = {
        "name": "MarkProbe",
        "version": VERSION,
        "schema": "markprobe.release.v1",
        "createdAt": RELEASE_TIME,
        "files": [
            {
                "path": path.relative_to(ROOT).as_posix(),
                "sha256": sha256(path),
                "bytes": path.stat().st_size,
            }
            for path in files
        ],
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def write_sbom() -> None:
    # Generate the detailed SPDX document first, then derive a compact
    # CycloneDX companion from the same declared dependency inventory.
    run("python3", "scripts/generate_sbom.py")
    spdx = json.loads((ROOT / "SBOM.spdx.json").read_text(encoding="utf-8"))
    components = []
    for package in spdx.get("packages", [])[1:]:
        version = package.get("versionInfo") or "NOASSERTION"
        components.append({
            "type": "library",
            "name": package.get("name", "unknown"),
            "version": version,
            "scope": "optional",
        })
    serial = uuid.uuid5(uuid.NAMESPACE_URL, f"https://markprobe.local/{VERSION}")
    sbom = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "serialNumber": f"urn:uuid:{serial}",
        "version": 1,
        "metadata": {
            "timestamp": RELEASE_TIME,
            "component": {
                "type": "application",
                "name": "markprobe",
                "version": VERSION,
                "licenses": [{"license": {"id": "Apache-2.0"}}],
            },
        },
        "components": components,
    }
    (ROOT / "SBOM.cdx.json").write_text(json.dumps(sbom, indent=2) + "\n", encoding="utf-8")


def zip_tree(root: Path, output: Path, prefix: str) -> None:
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(p for p in root.rglob("*") if p.is_file()):
            relative = path.relative_to(root)
            info = zipfile.ZipInfo(f"{prefix}/{relative.as_posix()}", date_time=ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if path.stat().st_mode & 0o111 else 0o644) << 16
            archive.writestr(info, path.read_bytes())


def tar_tree(root: Path, output: Path, prefix: str) -> None:
    with output.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w") as archive:
                for path in sorted(p for p in root.rglob("*") if p.is_file()):
                    relative = path.relative_to(root)
                    data = path.read_bytes()
                    info = tarfile.TarInfo(f"{prefix}/{relative.as_posix()}")
                    info.size = len(data)
                    info.mtime = TAR_MTIME
                    info.mode = 0o755 if path.stat().st_mode & 0o111 else 0o644
                    info.uid = info.gid = 0
                    info.uname = info.gname = "root"
                    archive.addfile(info, io.BytesIO(data))


def source_files() -> list[Path]:
    return sorted(path for path in ROOT.rglob("*") if include_source(path))


def write_source_zip(output: Path) -> None:
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in source_files():
            relative = path.relative_to(ROOT)
            info = zipfile.ZipInfo(f"{SOURCE_PREFIX}/{relative.as_posix()}", date_time=ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if path.stat().st_mode & 0o111 else 0o644) << 16
            archive.writestr(info, path.read_bytes())


def write_source_tar(output: Path) -> None:
    with output.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w") as archive:
                for path in source_files():
                    relative = path.relative_to(ROOT)
                    data = path.read_bytes()
                    info = tarfile.TarInfo(f"{SOURCE_PREFIX}/{relative.as_posix()}")
                    info.size = len(data)
                    info.mtime = TAR_MTIME
                    info.mode = 0o755 if path.stat().st_mode & 0o111 else 0o644
                    info.uid = info.gid = 0
                    info.uname = info.gname = "root"
                    archive.addfile(info, io.BytesIO(data))


def create_portable_tree(target: Path) -> None:
    shutil.copytree(ROOT / "dist" / "apps", target / "apps")
    shutil.copytree(ROOT / "dist" / "packages", target / "packages")
    shutil.copytree(ROOT / "fixtures", target / "fixtures")
    for name in ["markprobe", "markprobe.cmd", "LICENSE", "NOTICE", "VERSION", ".env.example"]:
        source = ROOT / "dist" / name if (ROOT / "dist" / name).exists() else ROOT / name
        shutil.copy2(source, target / name)
    package = {
        "name": "markprobe-portable",
        "version": VERSION,
        "private": True,
        "type": "module",
        "description": "Portable MarkProbe Web scanner and CLI",
        "license": "Apache-2.0",
        "engines": {"node": ">=22.0.0"},
        "scripts": {
            "start": "node apps/portable/server.js",
            "doctor": "node packages/cli/src/index.js doctor",
            "scan:demo": "node packages/cli/src/index.js scan fixtures/media/ai-metadata.png --offline",
        },
        "optionalDependencies": {"@contentauth/c2pa-node": "0.8.3"},
    }
    (target / "package.json").write_text(json.dumps(package, indent=2) + "\n", encoding="utf-8")
    (target / "start-web.sh").write_text(
        '#!/usr/bin/env sh\nset -eu\nROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\ncd "$ROOT"\nexec node apps/portable/server.js\n',
        encoding="utf-8",
    )
    (target / "start-web.sh").chmod(0o755)
    (target / "start-web.cmd").write_text(
        '@echo off\r\ncd /d "%~dp0"\r\nnode "apps\\portable\\server.js"\r\nif errorlevel 1 pause\r\n',
        encoding="utf-8",
    )
    (target / "start-web.ps1").write_text(
        '$ErrorActionPreference = "Stop"\n$Root = Split-Path -Parent $MyInvocation.MyCommand.Path\nSet-Location $Root\n& node "apps/portable/server.js"\n',
        encoding="utf-8",
    )
    for name in ["SBOM.spdx.json", "SBOM.cdx.json"]:
        shutil.copy2(ROOT / name, target / name)
    readme = f"""# MarkProbe Portable v{VERSION}

This archive contains the compiled, dependency-free MarkProbe CLI and Web scanner.
It requires Node.js 22 or newer.

## Start the Web scanner

Windows: double-click `start-web.cmd`.

macOS / Linux:

```bash
./start-web.sh
```

You can also run `npm start`. Open `http://127.0.0.1:3210`.

## Run the CLI

macOS / Linux:

```bash
./markprobe doctor
./markprobe scan fixtures/media/ai-metadata.png --offline
```

Windows:

```bat
markprobe.cmd doctor
markprobe.cmd scan fixtures\\media\\ai-metadata.png --offline
```

## Enable cryptographic C2PA validation

The portable scanner works without package installation, but the official C2PA
validator is optional. Install it in this directory with:

```bash
npm install
```

Without the optional SDK, MarkProbe reports only conservative, unverified
container markers and never calls them valid credentials.

## Interpretation boundary

`NO SUPPORTED SIGNAL FOUND` is not proof of human authorship.
"""
    (target / "README.md").write_text(readme, encoding="utf-8")


def main() -> None:
    run("node", "scripts/build-portable.mjs")
    write_sbom()
    write_release_manifest()

    source_zip = OUTPUT_DIR / f"{SOURCE_PREFIX}.zip"
    source_tar = OUTPUT_DIR / f"{SOURCE_PREFIX}.tar.gz"
    portable_zip = OUTPUT_DIR / f"{PORTABLE_PREFIX}.zip"
    for path in [source_zip, source_tar, portable_zip]:
        if path.exists():
            path.unlink()

    write_source_zip(source_zip)
    write_source_tar(source_tar)

    with tempfile.TemporaryDirectory(prefix="markprobe-portable-") as temporary:
        portable_root = Path(temporary)
        create_portable_tree(portable_root)
        zip_tree(portable_root, portable_zip, PORTABLE_PREFIX)

    artifacts = [source_zip, source_tar, portable_zip]
    checksums = OUTPUT_DIR / f"markprobe-v{VERSION}-SHA256SUMS.txt"
    checksums.write_text("".join(f"{sha256(path)}  {path.name}\n" for path in artifacts), encoding="utf-8")
    individual_checksums = []
    for artifact in artifacts:
        checksum_path = artifact.with_suffix(artifact.suffix + ".sha256")
        checksum_path.write_text(f"{sha256(artifact)}  {artifact.name}\n", encoding="utf-8")
        individual_checksums.append(checksum_path)

    print("Release artifacts:")
    for path in [*artifacts, checksums, *individual_checksums]:
        print(f"  {path} ({path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
