import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseGpx, parseGpxBytes } from "../../src/gpx/parse";
import { serializeGpx } from "../../src/gpx/serialize";

const fixtureDirectory = join(process.cwd(), "tests", "fixtures", "gpx");

describe("GPX validation", () => {
  it("returns an actionable malformed XML diagnostic", () => {
    const result = parseGpxBytes(readFileSync(join(fixtureDirectory, "malformed.gpx")));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]).toMatchObject({ code: "MALFORMED_XML", severity: "error" });
      expect(result.diagnostics[0]?.line).toBeTypeOf("number");
    }
  });

  it("rejects DOCTYPE instead of resolving entities", () => {
    const result = parseGpx(`<?xml version="1.0"?>
      <!DOCTYPE gpx [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
      <gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">&xxe;</gpx>`);
    expect(result).toEqual({
      ok: false,
      diagnostics: [
        {
          code: "UNSUPPORTED_XML_FEATURE",
          severity: "error",
          message: "DOCTYPE declarations are not supported in GPX files.",
        },
      ],
    });
  });

  it("rejects unsupported GPX versions", () => {
    const result = parseGpx(
      '<gpx version="2.0" creator="test" xmlns="http://www.topografix.com/GPX/2/0"/>',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.code).toBe("UNSUPPORTED_GPX_VERSION");
    }
  });

  it("rejects invalid coordinates", () => {
    const result = parseGpx(
      '<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="91" lon="x"/></trkseg></trk></gpx>',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics.filter((item) => item.code === "INVALID_COORDINATE")).toHaveLength(2);
    }
  });

  it("rejects invalid elevation and timestamps without normalizing source text", () => {
    const result = parseGpx(
      '<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><metadata><time>not-a-time</time></metadata><trk><trkseg><trkpt lat="53" lon="50"><ele>NaN</ele></trkpt></trkseg></trk></gpx>',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics.map((item) => item.code)).toEqual([
        "INVALID_ELEVATION",
        "INVALID_TIMESTAMP",
      ]);
    }
  });
});

describe("source-node transformation plan", () => {
  it("removes only the selected source node and preserves unknown XML", () => {
    const source = parseGpxBytes(readFileSync(join(fixtureDirectory, "gpx-1.1-extensions.gpx")));
    expect(source.ok).toBe(true);
    if (!source.ok) {
      return;
    }

    const pointId = source.document.projection.tracks[0]?.segments[0]?.points[1]?.sourceNodeId;
    expect(pointId).toBeDefined();
    if (pointId === undefined) {
      return;
    }

    const serialized = serializeGpx(source.document, { removeSourceNodeIds: [pointId] });
    expect(serialized).toContain("vendor:quality");
    expect(serialized).toContain("gpxx:TrackExtension");
    const reparsed = parseGpx(serialized);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.document.projection.tracks[0]?.segments[0]?.points).toHaveLength(1);
    }
  });

  it("rejects an unknown source-node identity", () => {
    const source = parseGpxBytes(readFileSync(join(fixtureDirectory, "empty.gpx")));
    expect(source.ok).toBe(true);
    if (source.ok) {
      expect(() =>
        serializeGpx(source.document, { removeSourceNodeIds: ["xml-999999"] }),
      ).toThrow("unknown source node");
    }
  });
});
