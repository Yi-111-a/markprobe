#!/usr/bin/env python3
"""Generate a small SPDX 2.3 SBOM from declared project dependencies."""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip()


def spdx_id(value: str) -> str:
    return "SPDXRef-" + re.sub(r"[^A-Za-z0-9.-]", "-", value).strip("-")


def npm_packages() -> dict[tuple[str, str], dict]:
    found: dict[tuple[str, str], dict] = {}
    for path in sorted(ROOT.rglob("package.json")):
        if any(part in {"node_modules", ".next", "dist"} for part in path.parts):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for section in ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies"):
            for name, version in data.get(section, {}).items():
                if str(version).startswith("workspace:"):
                    continue
                found[(name, str(version))] = {
                    "name": name,
                    "version": str(version),
                    "externalRefs": [{
                        "referenceCategory": "PACKAGE-MANAGER",
                        "referenceType": "purl",
                        "referenceLocator": f"pkg:npm/{name.replace('@', '%40')}@{str(version).lstrip('^~>=< ')}"
                    }]
                }
    return found


def python_packages() -> dict[tuple[str, str], dict]:
    text = (ROOT / "services/synthid/pyproject.toml").read_text(encoding="utf-8")
    found: dict[tuple[str, str], dict] = {}
    for match in re.finditer(r'^\s*"([A-Za-z0-9_.-]+)([^";]*)"\s*,?$', text, re.MULTILINE):
        name, constraint = match.groups()
        if name in {"Apache-2.0"}:
            continue
        version = constraint.strip() or "NOASSERTION"
        found[(name, version)] = {
            "name": name,
            "version": version,
            "externalRefs": [{
                "referenceCategory": "PACKAGE-MANAGER",
                "referenceType": "purl",
                "referenceLocator": f"pkg:pypi/{name.lower()}"
            }]
        }
    return found


def main() -> None:
    packages = [{
        "SPDXID": "SPDXRef-MarkProbe",
        "name": "MarkProbe",
        "versionInfo": VERSION,
        "downloadLocation": "NOASSERTION",
        "filesAnalyzed": False,
        "licenseConcluded": "Apache-2.0",
        "licenseDeclared": "Apache-2.0",
        "copyrightText": "NOASSERTION"
    }]
    relationships = []
    combined = list(npm_packages().values()) + list(python_packages().values())
    for index, item in enumerate(sorted(combined, key=lambda entry: (entry["name"].lower(), entry["version"]))):
        identifier = spdx_id(f"Dependency-{index}-{item['name']}")
        packages.append({
            "SPDXID": identifier,
            "name": item["name"],
            "versionInfo": item["version"],
            "downloadLocation": "NOASSERTION",
            "filesAnalyzed": False,
            "licenseConcluded": "NOASSERTION",
            "licenseDeclared": "NOASSERTION",
            "copyrightText": "NOASSERTION",
            "externalRefs": item["externalRefs"]
        })
        relationships.append({
            "spdxElementId": "SPDXRef-MarkProbe",
            "relationshipType": "DEPENDS_ON",
            "relatedSpdxElement": identifier
        })

    document = {
        "spdxVersion": "SPDX-2.3",
        "dataLicense": "CC0-1.0",
        "SPDXID": "SPDXRef-DOCUMENT",
        "name": f"MarkProbe-{VERSION}-SBOM",
        "documentNamespace": f"https://markprobe.local/spdx/markprobe-{VERSION}",
        "creationInfo": {
            "created": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "creators": ["Tool: MarkProbe generate_sbom.py"]
        },
        "documentDescribes": ["SPDXRef-MarkProbe"],
        "packages": packages,
        "relationships": relationships
    }
    output = ROOT / "SBOM.spdx.json"
    output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {output} with {len(packages) - 1} declared dependencies")


if __name__ == "__main__":
    main()
