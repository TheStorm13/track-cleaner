import type { DocumentId, MergedTrack, SourceReference } from "./model";

export interface ExportPreparation {
  readonly name: "Merged Track";
  readonly description: string;
  readonly sourceDocumentIds: readonly DocumentId[];
  readonly orderedSegmentSources: readonly (SourceReference | null)[];
  readonly retainedPointSources: readonly SourceReference[];
  readonly removedSourceNodeIdsByDocument: ReadonlyMap<DocumentId, ReadonlySet<string>>;
}

export function prepareTrackExport(
  original: MergedTrack,
  result: MergedTrack,
): ExportPreparation {
  const retainedPointIds = new Set(
    result.segments.flatMap((segment) => segment.points.map((point) => point.id)),
  );
  const removedByDocument = new Map<DocumentId, Set<string>>();
  for (const segment of original.segments) {
    for (const point of segment.points) {
      if (retainedPointIds.has(point.id)) {
        continue;
      }
      const removed = removedByDocument.get(point.source.documentId) ?? new Set<string>();
      removed.add(point.source.nodeId);
      removedByDocument.set(point.source.documentId, removed);
    }
  }

  return {
    name: "Merged Track",
    description: original.description,
    sourceDocumentIds: original.sourceDocumentIds,
    orderedSegmentSources: result.segments.map((segment) => segment.source),
    retainedPointSources: result.segments.flatMap((segment) =>
      segment.points.map((point) => point.source),
    ),
    removedSourceNodeIdsByDocument: removedByDocument,
  };
}
