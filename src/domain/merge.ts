import type { DomainDocument, MergedTrack, TrackSegment } from "./model";

export function mergeDocumentTracks(documents: readonly DomainDocument[]): MergedTrack | null {
  if (documents.length === 0) {
    return null;
  }

  const segments: TrackSegment[] = [];
  for (const document of documents) {
    for (const track of document.tracks) {
      segments.push(...track.segments);
    }
  }

  return {
    id: "merged-track",
    name: "Merged Track",
    description: `Merged from ${documents.length} tracks`,
    sourceDocumentIds: documents.map((document) => document.id),
    segments,
  };
}
