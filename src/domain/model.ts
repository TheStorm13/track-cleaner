export type DocumentId = string;
export type PointId = string;
export type SegmentId = string;
export type TrackId = string;
export type LoopId = string;

export interface SourceReference {
  readonly documentId: DocumentId;
  readonly nodeId: string;
}

export interface TrackPoint {
  readonly id: PointId;
  readonly source: SourceReference;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number | null;
  readonly time: {
    readonly text: string;
    readonly instant: string | null;
  } | null;
}

export interface TrackSegment {
  readonly id: SegmentId;
  readonly source: SourceReference | null;
  readonly points: readonly TrackPoint[];
}

export interface Track {
  readonly id: TrackId;
  readonly source: SourceReference | null;
  readonly name: string | null;
  readonly segments: readonly TrackSegment[];
}

export interface DomainDocument {
  readonly id: DocumentId;
  readonly creator: string;
  readonly metadata: {
    readonly name: string | null;
    readonly description: string | null;
  };
  readonly waypoints: readonly TrackPoint[];
  readonly routes: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly points: readonly TrackPoint[];
  }[];
  readonly tracks: readonly Track[];
}

export interface MergedTrack {
  readonly id: TrackId;
  readonly name: "Merged Track";
  readonly description: string;
  readonly sourceDocumentIds: readonly DocumentId[];
  readonly segments: readonly TrackSegment[];
}

export interface DetectedLoop {
  readonly id: LoopId;
  readonly segmentId: SegmentId;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly startPointId: PointId;
  readonly endPointId: PointId;
  readonly pathLengthMetres: number;
  readonly closureDistanceMetres: number;
}
