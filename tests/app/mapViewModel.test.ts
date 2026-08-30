import { describe, expect, it } from "vitest";
import { buildMapGeometry, buildMapViewModel } from "../../src/app/mapViewModel";
import type { ProcessingResult } from "../../src/app/sessionReducer";
import type { MergedTrack, TrackPoint } from "../../src/domain/model";

function point(id: string, latitude: number, longitude: number): TrackPoint {
  return { id, source: { documentId: "doc", nodeId: id }, latitude, longitude, elevation: null, time: null };
}

const points = [point("a", 10, 20), point("b", 11, 21), point("c", 12, 22), point("d", 13, 23)];
const track: MergedTrack = {
  id: "merged-track",
  name: "Merged Track",
  description: "test",
  sourceDocumentIds: ["doc"],
  segments: [{ id: "segment", source: { documentId: "doc", nodeId: "segment" }, points }],
};
const result: ProcessingResult = {
  mergedTrack: track,
  simplifiedTrack: track,
  loops: [{ id: "loop:segment:1-2", segmentId: "segment", startIndex: 1, endIndex: 2, startPointId: "b", endPointId: "c", pathLengthMetres: 150, closureDistanceMetres: 12 }],
};

describe("map view model", () => {
  it("derives ordered track and inclusive loop positions without exposing source XML", () => {
    const model = buildMapViewModel(result, new Set());
    expect(model.tracks.original[0]?.positions).toEqual([[10, 20], [11, 21], [12, 22], [13, 23]]);
    expect(model.loops[0]?.positions).toEqual([[11, 21], [12, 22]]);
    expect(model.bounds).toEqual([[10, 20], [13, 23]]);
    expect(model).not.toHaveProperty("xmlTree");
  });

  it("uses stable loop ids to select styling and derive the result preview", () => {
    const model = buildMapViewModel(result, new Set(["loop:segment:1-2"]));
    expect(model.loops[0]?.selected).toBe(true);
    expect(model.tracks.result[0]?.positions).toEqual([[10, 20], [13, 23]]);
  });

  it("reuses static coordinate geometry and skips result projection while its layer is hidden", () => {
    const geometry = buildMapGeometry(result);
    const model = buildMapViewModel(result, new Set(["loop:segment:1-2"]), { geometry, includeResult: false });
    expect(model.tracks.original).toBe(geometry.original);
    expect(model.tracks.simplified).toBe(geometry.simplified);
    expect(model.tracks.result).toEqual([]);
    expect(model.loops[0]?.selected).toBe(true);
  });
});
