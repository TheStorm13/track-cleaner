import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseGpxBytes } from "../../src/gpx/parse";
import { serializeGpx } from "../../src/gpx/serialize";

interface FixtureCounts {
  readonly waypoints: number;
  readonly routes: number;
  readonly routePoints: number;
  readonly tracks: number;
  readonly segments: number;
  readonly trackPoints: number;
}

interface FixtureExpectation {
  readonly validXml: boolean;
  readonly gpxVersion?: "1.0" | "1.1";
  readonly rootNamespace?: string;
  readonly counts?: FixtureCounts;
  readonly requiredNamespaceUris?: readonly string[];
  readonly requiredValues?: readonly string[];
}

interface CorpusManifest {
  readonly fixtures: Readonly<Record<string, FixtureExpectation>>;
}

const fixtureDirectory = join(process.cwd(), "tests", "fixtures", "gpx");
const manifest = JSON.parse(
  readFileSync(join(fixtureDirectory, "manifest.json"), "utf8"),
) as CorpusManifest;

function countProjection(document: ReturnType<typeof successfulParse>["document"]): FixtureCounts {
  return {
    waypoints: document.projection.waypoints.length,
    routes: document.projection.routes.length,
    routePoints: document.projection.routes.reduce((total, route) => total + route.points.length, 0),
    tracks: document.projection.tracks.length,
    segments: document.projection.tracks.reduce(
      (total, track) => total + track.segments.length,
      0,
    ),
    trackPoints: document.projection.tracks.reduce(
      (total, track) =>
        total + track.segments.reduce((subtotal, segment) => subtotal + segment.points.length, 0),
      0,
    ),
  };
}

function successfulParse(filename: string) {
  const result = parseGpxBytes(readFileSync(join(fixtureDirectory, filename)));
  if (!result.ok) {
    throw new Error(`${filename}: ${result.diagnostics.map((item) => item.message).join("; ")}`);
  }
  return result;
}

describe("GPX semantic round trip", () => {
  for (const [filename, expected] of Object.entries(manifest.fixtures)) {
    if (!expected.validXml) {
      continue;
    }

    it(`preserves ${filename}`, () => {
      const source = successfulParse(filename);
      expect(source.document.projection.version).toBe(expected.gpxVersion);
      expect(source.document.projection.rootNamespace).toBe(expected.rootNamespace);
      expect(countProjection(source.document)).toEqual(expected.counts);

      const serialized = serializeGpx(source.document);
      expect(serialized.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
      for (const namespaceUri of expected.requiredNamespaceUris ?? []) {
        expect(serialized).toContain(namespaceUri);
      }

      const reparsed = parseGpxBytes(new TextEncoder().encode(serialized));
      expect(reparsed.ok).toBe(true);
      if (!reparsed.ok) {
        return;
      }
      expect(reparsed.document.projection).toEqual(source.document.projection);
      expect(countProjection(reparsed.document)).toEqual(expected.counts);
    });
  }

  it("retains lexical coordinate, elevation and timestamp values", () => {
    const result = successfulParse("gpx-1.1-extensions.gpx");
    const points = result.document.projection.tracks[0]?.segments[0]?.points;
    expect(points?.[0]).toMatchObject({
      latitudeText: "53.200000001",
      longitudeText: "50.100000009",
      elevation: { text: "0", value: 0 },
      time: { text: "2026-08-30T08:00:00Z", instant: "2026-08-30T08:00:00.000Z" },
    });
    expect(points?.[1]?.elevation).toEqual({ text: "-2.75", value: -2.75 });
  });

  it("keeps timezone-less timestamps lexical without inventing an offset", () => {
    const result = successfulParse("edge-values.gpx");
    const point = result.document.projection.tracks[0]?.segments[0]?.points[2];
    expect(point?.time).toEqual({ text: "2026-08-30T10:01:00", instant: null });
  });
});
