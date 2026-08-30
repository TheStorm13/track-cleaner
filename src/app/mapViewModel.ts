import { cutSelectedLoops } from "../domain/cut";
import type { LoopId, MergedTrack } from "../domain/model";
import type { ProcessingResult } from "./sessionReducer";

export type MapPosition = [latitude: number, longitude: number];
export type TrackLayerVariant = "original" | "simplified" | "result";

export interface MapTrackLine {
  readonly segmentId: string;
  readonly positions: MapPosition[];
  readonly variant: TrackLayerVariant;
}

export interface MapLoopOverlay {
  readonly loopId: LoopId;
  readonly label: string;
  readonly positions: MapPosition[];
  readonly selected: boolean;
  readonly pathLengthMetres: number;
  readonly closureDistanceMetres: number;
}

export interface MapViewModel {
  readonly tracks: Readonly<Record<TrackLayerVariant, readonly MapTrackLine[]>>;
  readonly loops: readonly MapLoopOverlay[];
  readonly bounds: [MapPosition, MapPosition] | null;
}

export interface MapGeometry {
  readonly original: readonly MapTrackLine[];
  readonly simplified: readonly MapTrackLine[];
  readonly loops: readonly Omit<MapLoopOverlay, "selected">[];
  readonly bounds: [MapPosition, MapPosition] | null;
}

function trackLines(track: MergedTrack, variant: TrackLayerVariant): MapTrackLine[] {
  return track.segments
    .filter((segment) => segment.points.length >= 2)
    .map((segment) => ({
      segmentId: segment.id,
      positions: segment.points.map((point) => [point.latitude, point.longitude]),
      variant,
    }));
}

function trackBounds(track: MergedTrack): [MapPosition, MapPosition] | null {
  const points = track.segments.flatMap((segment) => segment.points);
  if (points.length === 0) return null;
  let south = points[0]?.latitude ?? 0;
  let north = south;
  let west = points[0]?.longitude ?? 0;
  let east = west;
  for (const point of points.slice(1)) {
    south = Math.min(south, point.latitude);
    north = Math.max(north, point.latitude);
    west = Math.min(west, point.longitude);
    east = Math.max(east, point.longitude);
  }
  return [[south, west], [north, east]];
}

export function buildMapGeometry(result: ProcessingResult): MapGeometry {
  const segmentsById = new Map(result.simplifiedTrack.segments.map((segment) => [segment.id, segment]));
  return {
    original: trackLines(result.mergedTrack, "original"),
    simplified: trackLines(result.simplifiedTrack, "simplified"),
    loops: result.loops.map((loop, index) => {
      const segment = segmentsById.get(loop.segmentId);
      return {
        loopId: loop.id,
        label: `Петля ${index + 1}`,
        positions: (segment?.points.slice(loop.startIndex, loop.endIndex + 1) ?? []).map(
          (point) => [point.latitude, point.longitude],
        ),
        pathLengthMetres: loop.pathLengthMetres,
        closureDistanceMetres: loop.closureDistanceMetres,
      };
    }),
    bounds: trackBounds(result.mergedTrack),
  };
}

export function buildMapViewModel(
  result: ProcessingResult,
  selectedLoopIds: ReadonlySet<LoopId>,
  options: { readonly geometry?: MapGeometry; readonly includeResult?: boolean } = {},
): MapViewModel {
  const geometry = options.geometry ?? buildMapGeometry(result);
  const includeResult = options.includeResult ?? true;
  const resultTrack = includeResult
    ? cutSelectedLoops(result.simplifiedTrack, result.loops, selectedLoopIds).track
    : null;
  return {
    tracks: {
      original: geometry.original,
      simplified: geometry.simplified,
      result: resultTrack === null ? [] : trackLines(resultTrack, "result"),
    },
    loops: geometry.loops.map((loop) => ({ ...loop, selected: selectedLoopIds.has(loop.loopId) })),
    bounds: geometry.bounds,
  };
}
