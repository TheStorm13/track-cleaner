import type { OrderedXmlNode } from "./xml";

export type GpxVersion = "1.0" | "1.1";
export type SourceNodeId = `xml-${number}`;

export interface GpxTimestamp {
  readonly text: string;
  readonly instant: string | null;
}

export interface GpxElevation {
  readonly text: string;
  readonly value: number;
}

export interface GpxPointProjection {
  readonly sourceNodeId: SourceNodeId;
  readonly latitudeText: string;
  readonly longitudeText: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: GpxElevation | null;
  readonly time: GpxTimestamp | null;
}

export interface GpxRouteProjection {
  readonly sourceNodeId: SourceNodeId;
  readonly name: string | null;
  readonly points: readonly GpxPointProjection[];
}

export interface GpxTrackSegmentProjection {
  readonly sourceNodeId: SourceNodeId;
  readonly points: readonly GpxPointProjection[];
}

export interface GpxTrackProjection {
  readonly sourceNodeId: SourceNodeId;
  readonly name: string | null;
  readonly segments: readonly GpxTrackSegmentProjection[];
}

export interface GpxMetadataProjection {
  readonly name: string | null;
  readonly description: string | null;
  readonly time: GpxTimestamp | null;
}

export interface GpxProjection {
  readonly version: GpxVersion;
  readonly creator: string;
  readonly rootNamespace: string;
  readonly metadata: GpxMetadataProjection;
  readonly waypoints: readonly GpxPointProjection[];
  readonly routes: readonly GpxRouteProjection[];
  readonly tracks: readonly GpxTrackProjection[];
}

export interface GpxDocument {
  readonly xmlTree: readonly OrderedXmlNode[];
  readonly projection: GpxProjection;
  readonly sourceNodes: ReadonlyMap<SourceNodeId, OrderedXmlNode>;
}

export interface GpxTransformationPlan {
  readonly removeSourceNodeIds: readonly SourceNodeId[];
}

export const NO_GPX_TRANSFORMATIONS: GpxTransformationPlan = {
  removeSourceNodeIds: [],
};
