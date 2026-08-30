import { trackPointDistanceMetres } from "./distance";
import type { MergedTrack, TrackPoint, TrackSegment } from "./model";

function highestPoint(points: readonly TrackPoint[]): TrackPoint {
  return points.reduce((highest, point) =>
    (point.elevation ?? 0) > (highest.elevation ?? 0) ? point : highest,
  );
}

function simplifySegment(segment: TrackSegment, minimumDistanceMetres: number): TrackSegment {
  if (segment.points.length === 0) {
    return { ...segment, points: [] };
  }

  const first = segment.points[0];
  const last = segment.points[segment.points.length - 1];
  if (first === undefined || last === undefined) {
    return { ...segment, points: [] };
  }
  const keyPointIds = new Set([first.id, last.id, highestPoint(segment.points).id]);
  const retained: TrackPoint[] = [first];
  let lastRetained = first;

  for (const point of segment.points.slice(1)) {
    if (
      keyPointIds.has(point.id) ||
      trackPointDistanceMetres(lastRetained, point) >= minimumDistanceMetres
    ) {
      retained.push(point);
      lastRetained = point;
    }
  }

  return { ...segment, points: retained };
}

export function simplifyTrack(
  track: MergedTrack,
  minimumDistanceMetres: number,
): MergedTrack {
  return {
    ...track,
    segments: track.segments
      .map((segment) => simplifySegment(segment, minimumDistanceMetres))
      .filter((segment) => segment.points.length > 0),
  };
}
