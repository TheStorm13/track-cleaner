import { describe, expect, it } from "vitest";

import { detectLoops } from "../../src/domain/loopDetector";
import type { MergedTrack } from "../../src/domain/model";
import { runLoopDetectionJob } from "../../src/workers/loopDetectionRunner";
import { toLoopDetectionPayload } from "../../src/workers/protocol";

function loopTrack(): MergedTrack {
  const coordinates = [
    [0, 0],
    [0.0001, 0],
    [0.0001, 0.0001],
    [0, 0.0001],
    [0, 0],
  ] as const;
  return {
    id: "merged-track",
    name: "Merged Track",
    description: "Merged from 1 tracks",
    sourceDocumentIds: ["source"],
    segments: ["first", "second"].map((segmentId, segmentIndex) => ({
      id: segmentId,
      source: { documentId: "source", nodeId: segmentId },
      points: coordinates.map(([latitude, longitude], pointIndex) => ({
        id: `${segmentId}-${pointIndex}`,
        source: { documentId: "source", nodeId: `${segmentIndex}-${pointIndex}` },
        latitude: latitude + segmentIndex,
        longitude: longitude + segmentIndex,
        elevation: null,
        time: null,
      })),
    })),
  };
}

const options = {
  minimumLoopLengthMetres: 40,
  maximumLoopLengthMetres: 50,
  loopClosureThresholdMetres: 1,
};

describe("worker loop detection runner", () => {
  it("matches the pure detector and reports monotonic real progress", async () => {
    const track = loopTrack();
    const progress: { completed: number; total: number }[] = [];
    const result = await runLoopDetectionJob(
      { segments: toLoopDetectionPayload(track), options },
      {
        isCancelled: () => false,
        onProgress: (completed, total) => progress.push({ completed, total }),
        yieldInterval: 2,
        yieldControl: () => Promise.resolve(),
      },
    );

    expect(result).toEqual({ status: "completed", loops: detectLoops(track, options) });
    expect(progress[0]).toEqual({ completed: 0, total: 10 });
    expect(progress.at(-1)).toEqual({ completed: 10, total: 10 });
    expect(progress.every((item, index) => index === 0 || item.completed >= progress[index - 1]!.completed)).toBe(true);
  });

  it("cooperatively cancels after yielding without returning partial results", async () => {
    let cancelled = false;
    const result = await runLoopDetectionJob(
      { segments: toLoopDetectionPayload(loopTrack()), options },
      {
        isCancelled: () => cancelled,
        onProgress: (completed) => {
          if (completed >= 2) {
            cancelled = true;
          }
        },
        yieldInterval: 2,
        yieldControl: () => Promise.resolve(),
      },
    );
    expect(result).toEqual({ status: "cancelled" });
  });
});
