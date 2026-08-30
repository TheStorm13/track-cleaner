import { bench, describe } from "vitest";
import { buildMapGeometry, buildMapViewModel } from "../../src/app/mapViewModel";
import type { ProcessingResult } from "../../src/app/sessionReducer";
import type { MergedTrack, TrackPoint } from "../../src/domain/model";
import { runLoopDetectionJob } from "../../src/workers/loopDetectionRunner";
import { toLoopDetectionPayload } from "../../src/workers/protocol";

function resultWithPointCount(pointCount: number): ProcessingResult {
  const points: TrackPoint[] = Array.from({ length: pointCount }, (_, index) => ({
    id: `point-${index}`,
    source: { documentId: "benchmark", nodeId: `point-${index}` },
    latitude: 53 + index * 0.00001,
    longitude: 50 + Math.sin(index / 100) * 0.001,
    elevation: null,
    time: null,
  }));
  const track: MergedTrack = {
    id: "benchmark-track",
    name: "Merged Track",
    description: "Synthetic Stage 9 dataset",
    sourceDocumentIds: ["benchmark"],
    segments: [{ id: "benchmark-segment", source: { documentId: "benchmark", nodeId: "segment" }, points }],
  };
  return { mergedTrack: track, simplifiedTrack: track, loops: [] };
}

for (const pointCount of [10_000, 50_000, 100_000, 250_000]) {
  describe(`${pointCount.toLocaleString("en-US")} points`, () => {
    const result = resultWithPointCount(pointCount);
    const geometry = buildMapGeometry(result);

    bench("build static map geometry", () => {
      buildMapGeometry(result);
    });

    bench("update selection while result layer is hidden", () => {
      buildMapViewModel(result, new Set(), { geometry, includeResult: false });
    });

    bench("structured-clone worker payload", () => {
      structuredClone(toLoopDetectionPayload(result.simplifiedTrack));
    });

    bench("scan track with bounded candidate distance", async () => {
      await runLoopDetectionJob(
        {
          segments: toLoopDetectionPayload(result.simplifiedTrack),
          options: {
            minimumLoopLengthMetres: 50,
            maximumLoopLengthMetres: 100,
            loopClosureThresholdMetres: 10,
          },
        },
        { isCancelled: () => false, onProgress: () => undefined, yieldInterval: pointCount + 1, yieldControl: async () => undefined },
      );
    });
  });
}
