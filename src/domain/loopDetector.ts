import { trackPointDistanceMetres } from "./distance";
import type { DetectedLoop, MergedTrack, TrackSegment } from "./model";
import type { ProcessingOptions } from "./processingOptions";

function rangesOverlap(
  start: number,
  end: number,
  ranges: readonly { readonly startIndex: number; readonly endIndex: number }[],
): boolean {
  return ranges.some((range) => Math.max(start, range.startIndex) <= Math.min(end, range.endIndex));
}

export function detectLoopFromStartIndex(
  segment: TrackSegment,
  options: Pick<
    ProcessingOptions,
    "minimumLoopLengthMetres" | "maximumLoopLengthMetres" | "loopClosureThresholdMetres"
  >,
  startIndex: number,
  acceptedLoops: readonly DetectedLoop[],
): DetectedLoop | null {
  let pathLengthMetres = 0;
  for (let endIndex = startIndex + 1; endIndex < segment.points.length; endIndex += 1) {
    const previous = segment.points[endIndex - 1];
    const current = segment.points[endIndex];
    const start = segment.points[startIndex];
    if (previous === undefined || current === undefined || start === undefined) {
      continue;
    }

    pathLengthMetres += trackPointDistanceMetres(previous, current);
    if (pathLengthMetres > options.maximumLoopLengthMetres) {
      break;
    }

    const closureDistanceMetres = trackPointDistanceMetres(start, current);
    if (
      closureDistanceMetres < options.loopClosureThresholdMetres &&
      pathLengthMetres > options.minimumLoopLengthMetres
    ) {
      if (rangesOverlap(startIndex, endIndex, acceptedLoops)) {
        continue;
      }
      return {
        id: `loop:${segment.id}:${startIndex}-${endIndex}`,
        segmentId: segment.id,
        startIndex,
        endIndex,
        startPointId: start.id,
        endPointId: current.id,
        pathLengthMetres,
        closureDistanceMetres,
      };
    }
  }
  return null;
}

export function detectLoopsInSegment(
  segment: TrackSegment,
  options: Pick<
    ProcessingOptions,
    "minimumLoopLengthMetres" | "maximumLoopLengthMetres" | "loopClosureThresholdMetres"
  >,
): DetectedLoop[] {
  const loops: DetectedLoop[] = [];

  for (let startIndex = 0; startIndex < segment.points.length; startIndex += 1) {
    const loop = detectLoopFromStartIndex(segment, options, startIndex, loops);
    if (loop !== null) {
      loops.push(loop);
    }
  }

  return loops;
}

export function detectLoops(
  track: MergedTrack,
  options: Pick<
    ProcessingOptions,
    "minimumLoopLengthMetres" | "maximumLoopLengthMetres" | "loopClosureThresholdMetres"
  >,
): DetectedLoop[] {
  return track.segments.flatMap((segment) => detectLoopsInSegment(segment, options));
}
