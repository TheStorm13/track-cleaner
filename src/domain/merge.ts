import type { DomainDocument, MergedTrack, TrackSegment } from "./model";
import { trackPointDistanceMetres } from "./distance";

export const SEGMENT_JOIN_MAX_DISTANCE_METRES = 1_000;
export const SEGMENT_JOIN_MAX_TIME_GAP_MILLISECONDS = 24 * 60 * 60 * 1_000;

function pointInstant(point: TrackSegment["points"][number] | undefined): number | null {
  if (point?.time?.instant === null || point?.time === null || point === undefined) return null;
  const instant = Date.parse(point.time.instant);
  return Number.isFinite(instant) ? instant : null;
}

function segmentStartInstant(segment: TrackSegment): number | null {
  return pointInstant(segment.points[0]);
}

function canJoinSegments(previous: TrackSegment, next: TrackSegment): boolean {
  const previousPoint = previous.points[previous.points.length - 1];
  const nextPoint = next.points[0];
  const previousInstant = pointInstant(previousPoint);
  const nextInstant = pointInstant(nextPoint);
  if (previousPoint === undefined || nextPoint === undefined || previousInstant === null || nextInstant === null) return false;
  const timeGap = nextInstant - previousInstant;
  return timeGap >= 0
    && timeGap <= SEGMENT_JOIN_MAX_TIME_GAP_MILLISECONDS
    && trackPointDistanceMetres(previousPoint, nextPoint) <= SEGMENT_JOIN_MAX_DISTANCE_METRES;
}

function joinNearbySegments(segments: readonly TrackSegment[]): TrackSegment[] {
  const ordered = segments
    .map((segment, inputIndex) => ({ segment, inputIndex, startInstant: segmentStartInstant(segment) }))
    .sort((first, second) => {
      if (first.startInstant === null && second.startInstant === null) return first.inputIndex - second.inputIndex;
      if (first.startInstant === null) return 1;
      if (second.startInstant === null) return -1;
      return first.startInstant - second.startInstant || first.inputIndex - second.inputIndex;
    });
  const groups: TrackSegment[][] = [];
  for (const { segment } of ordered) {
    const group = groups[groups.length - 1];
    const previous = group?.[group.length - 1];
    if (group !== undefined && previous !== undefined && canJoinSegments(previous, segment)) group.push(segment);
    else groups.push([segment]);
  }
  return groups.map((group, index) => group.length === 1
    ? group[0] as TrackSegment
    : {
        id: `merged-segment-${index + 1}`,
        source: null,
        points: group.flatMap((segment) => segment.points),
      });
}

export function mergeDocumentTracks(
  documents: readonly DomainDocument[],
  preserveSegmentStructure = true,
): MergedTrack | null {
  if (documents.length === 0) {
    return null;
  }

  const segments: TrackSegment[] = [];
  for (const document of documents) {
    for (const track of document.tracks) {
      segments.push(...track.segments);
    }
  }

  const outputSegments = preserveSegmentStructure ? segments : joinNearbySegments(segments);

  return {
    id: "merged-track",
    name: "Merged Track",
    description: `Merged from ${documents.length} tracks`,
    sourceDocumentIds: documents.map((document) => document.id),
    segments: outputSegments,
  };
}
