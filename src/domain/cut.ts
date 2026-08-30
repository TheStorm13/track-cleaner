import type { DetectedLoop, LoopId, MergedTrack, SegmentId } from "./model";

export interface CutResult {
  readonly track: MergedTrack;
  readonly removedPointIds: ReadonlySet<string>;
}

export function cutSelectedLoops(
  track: MergedTrack,
  loops: readonly DetectedLoop[],
  selectedLoopIds: ReadonlySet<LoopId>,
): CutResult {
  const removals = new Map<SegmentId, Set<number>>();
  for (const loop of loops) {
    if (!selectedLoopIds.has(loop.id)) {
      continue;
    }
    const indices = removals.get(loop.segmentId) ?? new Set<number>();
    for (let index = loop.startIndex; index <= loop.endIndex; index += 1) {
      indices.add(index);
    }
    removals.set(loop.segmentId, indices);
  }

  const removedPointIds = new Set<string>();
  const segments = track.segments.map((segment) => {
    const indices = removals.get(segment.id);
    if (indices === undefined) {
      return segment;
    }
    return {
      ...segment,
      points: segment.points.filter((point, index) => {
        const remove = indices.has(index);
        if (remove) {
          removedPointIds.add(point.id);
        }
        return !remove;
      }),
    };
  });

  return { track: { ...track, segments }, removedPointIds };
}
