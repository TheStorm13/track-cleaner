import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { cutSelectedLoops } from "../../src/domain/cut";
import { EARTH_RADIUS_METRES, haversineDistanceMetres } from "../../src/domain/distance";
import { prepareTrackExport } from "../../src/domain/exportPreparation";
import { detectLoops, detectLoopsInSegment } from "../../src/domain/loopDetector";
import { mergeDocumentTracks } from "../../src/domain/merge";
import type {
  DomainDocument,
  MergedTrack,
  TrackPoint,
  TrackSegment,
} from "../../src/domain/model";
import {
  DEFAULT_PROCESSING_OPTIONS,
  validateProcessingOptions,
} from "../../src/domain/processingOptions";
import { simplifyTrack } from "../../src/domain/simplify";
import { sortDocumentsNewestFirst } from "../../src/domain/sortDocuments";
import { parseGpxBytes } from "../../src/gpx/parse";
import { toDomainDocument } from "../../src/gpx/toDomain";

const fixtureDirectory = join(process.cwd(), "tests", "fixtures", "gpx");

function fixtureDocument(filename: string, id: string): DomainDocument {
  const parsed = parseGpxBytes(readFileSync(join(fixtureDirectory, filename)));
  if (!parsed.ok) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("; "));
  }
  return toDomainDocument(id, parsed.document);
}

function point(id: string, latitude: number, longitude: number, elevation: number | null = null, instant: string | null = null): TrackPoint {
  return {
    id,
    source: { documentId: "source", nodeId: id },
    latitude,
    longitude,
    elevation,
    time: instant === null ? null : { text: instant, instant },
  };
}

function segment(id: string, points: readonly TrackPoint[]): TrackSegment {
  return { id, source: { documentId: "source", nodeId: id }, points };
}

function documentWithSegments(id: string, segments: readonly TrackSegment[]): DomainDocument {
  return {
    id,
    creator: "test",
    metadata: { name: null, description: null },
    waypoints: [],
    routes: [],
    tracks: [{ id: `${id}:track`, source: null, name: null, segments }],
  };
}

function merged(segments: readonly TrackSegment[]): MergedTrack {
  return {
    id: "merged-track",
    name: "Merged Track",
    description: "Merged from 1 tracks",
    sourceDocumentIds: ["source"],
    segments,
  };
}

describe("processing options", () => {
  it("accepts the legacy defaults with explicit metre units", () => {
    expect(validateProcessingOptions(DEFAULT_PROCESSING_OPTIONS)).toEqual({
      ok: true,
      value: DEFAULT_PROCESSING_OPTIONS,
    });
  });

  it("rejects non-finite, negative and inverted ranges", () => {
    const result = validateProcessingOptions({
      simplifyDistanceMetres: Number.NaN,
      minimumLoopLengthMetres: 100,
      maximumLoopLengthMetres: 50,
      loopClosureThresholdMetres: -1,
      preserveSegmentStructure: false,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.field)).toEqual([
        "simplifyDistanceMetres",
        "loopClosureThresholdMetres",
        "minimumLoopLengthMetres",
      ]);
    }
  });
});

describe("distance", () => {
  it("uses the fixed 6,371,000 metre radius and ignores elevation", () => {
    expect(EARTH_RADIUS_METRES).toBe(6_371_000);
    expect(
      haversineDistanceMetres(
        { latitude: 0, longitude: 0 },
        { latitude: 0.001, longitude: 0 },
      ),
    ).toBeCloseTo(111.1949266, 6);
  });
});

describe("sorting and merging", () => {
  it("sorts newest first, keeps undated documents first, and remains stable", () => {
    const dated = fixtureDocument("gpx-1.0-metadata-routes.gpx", "dated");
    const newer = fixtureDocument("gpx-1.1-extensions.gpx", "newer");
    const undatedA = fixtureDocument("empty.gpx", "undated-a");
    const undatedB = fixtureDocument("loop-semantics.gpx", "undated-b");
    expect(sortDocumentsNewestFirst([dated, undatedA, newer, undatedB]).map((item) => item.id)).toEqual([
      "undated-a",
      "undated-b",
      "newer",
      "dated",
    ]);
  });

  it("merges every source segment in document/track/segment order", () => {
    const first = fixtureDocument("gpx-1.0-metadata-routes.gpx", "first");
    const second = fixtureDocument("gpx-1.1-extensions.gpx", "second");
    const result = mergeDocumentTracks([first, second]);
    expect(result).not.toBeNull();
    expect(result?.name).toBe("Merged Track");
    expect(result?.description).toBe("Merged from 2 tracks");
    expect(result?.segments.map((item) => item.points.length)).toEqual([2, 1, 1, 2]);
    expect(result?.sourceDocumentIds).toEqual(["first", "second"]);
  });

  it("joins only chronologically adjacent segments within one kilometre and 24 hours", () => {
    const first = segment("first", [
      point("p0", 0, 0, null, "2026-01-01T00:00:00Z"),
      point("p1", 0, 0.001, null, "2026-01-01T00:10:00Z"),
    ]);
    const nearby = segment("nearby", [
      point("p2", 0, 0.002, null, "2026-01-01T01:00:00Z"),
      point("p3", 0, 0.003, null, "2026-01-01T01:10:00Z"),
    ]);
    const farAway = segment("far-away", [
      point("p4", 0, 0.02, null, "2026-01-01T02:00:00Z"),
    ]);
    const tooLate = segment("too-late", [
      point("p5", 0, 0.0201, null, "2026-01-02T02:00:00.001Z"),
    ]);
    const undated = segment("undated", [point("p6", 0, 0.0202)]);
    const result = mergeDocumentTracks([documentWithSegments("source", [tooLate, undated, nearby, first, farAway])], false);

    expect(result?.segments.map((item) => item.points.map((item) => item.id))).toEqual([
      ["p0", "p1", "p2", "p3"],
      ["p4"],
      ["p5"],
      ["p6"],
    ]);
    expect(result?.segments[0]?.source).toBeNull();
    expect(result?.segments.slice(1).every((item) => item.source !== null)).toBe(true);
  });

  it("includes the exact one-kilometre and 24-hour join boundaries", () => {
    const latitudeDelta = (1000 / EARTH_RADIUS_METRES) * (180 / Math.PI);
    const first = segment("first", [point("p0", 0, 0, null, "2026-01-01T00:00:00Z")]);
    const second = segment("second", [point("p1", latitudeDelta, 0, null, "2026-01-02T00:00:00Z")]);
    const result = mergeDocumentTracks([documentWithSegments("source", [second, first])], false);

    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]?.points.map((item) => item.id)).toEqual(["p0", "p1"]);
  });
});

describe("simplification", () => {
  it("uses the last retained point and always retains first, last and legacy highest point", () => {
    const points = [
      point("p0", 0, 0, -5),
      point("p1", 0.00001, 0, -10),
      point("p2", 0.00002, 0, null),
      point("p3", 0.00003, 0, -1),
      point("p4", 0.0002, 0, -2),
    ];
    const result = simplifyTrack(merged([segment("segment", points)]), 10);
    expect(result.segments[0]?.points.map((item) => item.id)).toEqual(["p0", "p2", "p4"]);
  });

  it("drops empty segments and preserves a one-point segment", () => {
    const result = simplifyTrack(
      merged([segment("empty", []), segment("single", [point("only", 1, 1)])]),
      10,
    );
    expect(result.segments.map((item) => item.id)).toEqual(["single"]);
    expect(result.segments[0]?.points).toHaveLength(1);
  });
});

describe("loop detection and range cutting", () => {
  it("finds deterministic inclusive ranges independently in each source segment", () => {
    const document = fixtureDocument("loop-semantics.gpx", "loops");
    const track = mergeDocumentTracks([document]);
    expect(track).not.toBeNull();
    if (track === null) {
      return;
    }
    const loops = detectLoops(track, {
      minimumLoopLengthMetres: 40,
      maximumLoopLengthMetres: 50,
      loopClosureThresholdMetres: 1,
    });
    expect(loops.map(({ startIndex, endIndex }) => [startIndex, endIndex])).toEqual([
      [0, 4],
      [0, 4],
    ]);
    expect(new Set(loops.map((loop) => loop.segmentId)).size).toBe(2);
  });

  it("keeps minimum and closure strict while maximum is inclusive", () => {
    const square = segment("square", [
      point("p0", 0, 0),
      point("p1", 0.0001, 0),
      point("p2", 0.0001, 0.0001),
      point("p3", 0, 0.0001),
      point("p4", 0, 0),
    ]);
    const baseline = detectLoopsInSegment(square, {
      minimumLoopLengthMetres: 0,
      maximumLoopLengthMetres: 100,
      loopClosureThresholdMetres: 1,
    })[0];
    expect(baseline).toBeDefined();
    if (baseline === undefined) {
      return;
    }
    expect(
      detectLoopsInSegment(square, {
        minimumLoopLengthMetres: baseline.pathLengthMetres,
        maximumLoopLengthMetres: baseline.pathLengthMetres,
        loopClosureThresholdMetres: 1,
      }),
    ).toEqual([]);
    expect(
      detectLoopsInSegment(square, {
        minimumLoopLengthMetres: baseline.pathLengthMetres - Number.EPSILON * 100,
        maximumLoopLengthMetres: baseline.pathLengthMetres,
        loopClosureThresholdMetres: baseline.closureDistanceMetres,
      }),
    ).toEqual([]);
    expect(
      detectLoopsInSegment(square, {
        minimumLoopLengthMetres: 40,
        maximumLoopLengthMetres: baseline.pathLengthMetres,
        loopClosureThresholdMetres: 1,
      }),
    ).toHaveLength(1);
  });

  it("cuts selected source ranges without removing equal coordinates elsewhere", () => {
    const loopSegment = segment("loop", [
      point("p0", 0, 0),
      point("p1", 0.0001, 0),
      point("p2", 0.0001, 0.0001),
      point("p3", 0, 0.0001),
      point("p4", 0, 0),
    ]);
    const repeatedVisit = segment("repeat", [point("different-id", 0, 0)]);
    const track = merged([loopSegment, repeatedVisit]);
    const loops = detectLoops(track, {
      minimumLoopLengthMetres: 40,
      maximumLoopLengthMetres: 50,
      loopClosureThresholdMetres: 1,
    });
    const selected = new Set(loops.slice(0, 1).map((loop) => loop.id));
    const result = cutSelectedLoops(track, loops, selected);
    expect(result.track.segments[0]?.points).toEqual([]);
    expect(result.track.segments[1]?.points.map((item) => item.id)).toEqual(["different-id"]);
    expect(result.removedPointIds).toEqual(new Set(["p0", "p1", "p2", "p3", "p4"]));

    const preparation = prepareTrackExport(track, result.track);
    expect(preparation.removedSourceNodeIdsByDocument.get("source")).toEqual(
      new Set(["p0", "p1", "p2", "p3", "p4"]),
    );
    expect(preparation.retainedPointSources).toEqual([
      { documentId: "source", nodeId: "different-id" },
    ]);
  });
});
