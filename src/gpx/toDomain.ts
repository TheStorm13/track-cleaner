import type {
  DomainDocument,
  DocumentId,
  Track,
  TrackPoint,
  TrackSegment,
} from "../domain/model";
import type {
  GpxDocument,
  GpxPointProjection,
  GpxTrackProjection,
  GpxTrackSegmentProjection,
} from "./model";

function pointFromProjection(
  documentId: DocumentId,
  point: GpxPointProjection,
): TrackPoint {
  return {
    id: `${documentId}:${point.sourceNodeId}`,
    source: { documentId, nodeId: point.sourceNodeId },
    latitude: point.latitude,
    longitude: point.longitude,
    elevation: point.elevation?.value ?? null,
    time: point.time,
  };
}

function segmentFromProjection(
  documentId: DocumentId,
  segment: GpxTrackSegmentProjection,
): TrackSegment {
  return {
    id: `${documentId}:${segment.sourceNodeId}`,
    source: { documentId, nodeId: segment.sourceNodeId },
    points: segment.points.map((point) => pointFromProjection(documentId, point)),
  };
}

function trackFromProjection(documentId: DocumentId, track: GpxTrackProjection): Track {
  return {
    id: `${documentId}:${track.sourceNodeId}`,
    source: { documentId, nodeId: track.sourceNodeId },
    name: track.name,
    segments: track.segments.map((segment) => segmentFromProjection(documentId, segment)),
  };
}

export function toDomainDocument(documentId: DocumentId, document: GpxDocument): DomainDocument {
  return {
    id: documentId,
    creator: document.projection.creator,
    metadata: {
      name: document.projection.metadata.name,
      description: document.projection.metadata.description,
    },
    waypoints: document.projection.waypoints.map((point) =>
      pointFromProjection(documentId, point),
    ),
    routes: document.projection.routes.map((route) => ({
      id: `${documentId}:${route.sourceNodeId}`,
      name: route.name,
      points: route.points.map((point) => pointFromProjection(documentId, point)),
    })),
    tracks: document.projection.tracks.map((track) => trackFromProjection(documentId, track)),
  };
}
