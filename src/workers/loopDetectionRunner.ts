import { detectLoopFromStartIndex } from "../domain/loopDetector";
import type { DetectedLoop, TrackSegment } from "../domain/model";
import type { LoopDetectionPayload } from "./protocol";

const DEFAULT_YIELD_INTERVAL = 32;

export interface LoopDetectionRunnerHooks {
  readonly isCancelled: () => boolean;
  readonly onProgress: (completed: number, total: number) => void;
  readonly yieldControl?: () => Promise<void>;
  readonly yieldInterval?: number;
}

export type LoopDetectionRunResult =
  | { readonly status: "completed"; readonly loops: readonly DetectedLoop[] }
  | { readonly status: "cancelled" };

function workerSegmentToDomain(segment: LoopDetectionPayload["segments"][number]): TrackSegment {
  return {
    id: segment.id,
    source: { documentId: "worker", nodeId: segment.id },
    points: segment.points.map((point) => ({
      id: point.id,
      source: { documentId: "worker", nodeId: point.id },
      latitude: point.latitude,
      longitude: point.longitude,
      elevation: null,
      time: null,
    })),
  };
}

function defaultYieldControl(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function runLoopDetectionJob(
  payload: LoopDetectionPayload,
  hooks: LoopDetectionRunnerHooks,
): Promise<LoopDetectionRunResult> {
  const segments = payload.segments.map(workerSegmentToDomain);
  const total = segments.reduce((count, segment) => count + segment.points.length, 0);
  const loops: DetectedLoop[] = [];
  let completed = 0;
  const yieldInterval = Math.max(1, hooks.yieldInterval ?? DEFAULT_YIELD_INTERVAL);
  const yieldControl = hooks.yieldControl ?? defaultYieldControl;

  hooks.onProgress(0, total);
  for (const segment of segments) {
    const segmentLoops: DetectedLoop[] = [];
    for (let startIndex = 0; startIndex < segment.points.length; startIndex += 1) {
      if (hooks.isCancelled()) {
        return { status: "cancelled" };
      }

      const loop = detectLoopFromStartIndex(
        segment,
        payload.options,
        startIndex,
        segmentLoops,
      );
      if (loop !== null) {
        segmentLoops.push(loop);
      }
      completed += 1;

      if (completed % yieldInterval === 0 || completed === total) {
        hooks.onProgress(completed, total);
        await yieldControl();
      }
    }
    loops.push(...segmentLoops);
  }

  if (hooks.isCancelled()) {
    return { status: "cancelled" };
  }
  if (total === 0) {
    hooks.onProgress(0, 0);
  }
  return { status: "completed", loops };
}
