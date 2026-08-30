from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path


CORPUS_DIR = Path(__file__).parent / "gpx"
MANIFEST_PATH = CORPUS_DIR / "manifest.json"


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def namespace_uri(tag: str) -> str:
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def count_elements(root: ET.Element) -> dict[str, int]:
    root_namespace = namespace_uri(root.tag)
    names = [
        local_name(element.tag)
        for element in root.iter()
        if namespace_uri(element.tag) == root_namespace
    ]
    return {
        "waypoints": names.count("wpt"),
        "routes": names.count("rte"),
        "routePoints": names.count("rtept"),
        "tracks": names.count("trk"),
        "segments": names.count("trkseg"),
        "trackPoints": names.count("trkpt"),
    }


def verify_valid_fixture(path: Path, expected: dict[str, object]) -> None:
    tree = ET.parse(path)
    root = tree.getroot()
    assert local_name(root.tag) == "gpx", f"{path.name}: root is not gpx"
    assert root.attrib.get("version") == expected["gpxVersion"], f"{path.name}: GPX version"
    assert namespace_uri(root.tag) == expected["rootNamespace"], f"{path.name}: root namespace"
    assert count_elements(root) == expected["counts"], f"{path.name}: element counts"

    serialized_text = ET.tostring(root, encoding="unicode")
    decoded_source = path.read_bytes().decode("iso-8859-1" if "iso-8859-1" in path.name else "utf-8")
    searchable = f"{decoded_source}\n{serialized_text}"
    for required in expected.get("requiredValues", []):
        assert required in searchable, f"{path.name}: missing value {required!r}"
    for uri in expected.get("requiredNamespaceUris", []):
        assert uri in searchable, f"{path.name}: missing namespace URI {uri!r}"


def verify_malformed_fixture(path: Path) -> None:
    try:
        ET.parse(path)
    except ET.ParseError:
        return
    raise AssertionError(f"{path.name}: expected malformed XML")


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    fixtures = manifest["fixtures"]
    listed_files = set(fixtures)
    actual_files = {path.name for path in CORPUS_DIR.glob("*.gpx")}
    assert listed_files == actual_files, "manifest and fixture file lists differ"

    for filename, expected in fixtures.items():
        path = CORPUS_DIR / filename
        if expected["validXml"]:
            verify_valid_fixture(path, expected)
        else:
            verify_malformed_fixture(path)

    print(f"Verified {len(fixtures)} GPX compatibility fixtures.")


if __name__ == "__main__":
    main()
