import type { DomainDocument } from "./model";

function earliestTrackInstant(document: DomainDocument): number | null {
  let earliest: number | null = null;
  for (const track of document.tracks) {
    for (const segment of track.segments) {
      for (const point of segment.points) {
        if (point.time?.instant === null || point.time === null) {
          continue;
        }
        const value = Date.parse(point.time.instant);
        if (Number.isFinite(value) && (earliest === null || value < earliest)) {
          earliest = value;
        }
      }
    }
  }
  return earliest;
}

export function sortDocumentsNewestFirst(
  documents: readonly DomainDocument[],
): DomainDocument[] {
  return documents
    .map((document, inputIndex) => ({ document, inputIndex, time: earliestTrackInstant(document) }))
    .sort((first, second) => {
      if (first.time === null && second.time === null) {
        return first.inputIndex - second.inputIndex;
      }
      if (first.time === null) {
        return -1;
      }
      if (second.time === null) {
        return 1;
      }
      return second.time - first.time || first.inputIndex - second.inputIndex;
    })
    .map(({ document }) => document);
}
