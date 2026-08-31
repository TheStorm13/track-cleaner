import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeDocumentTracks } from "../../src/domain/merge";
import { serializeMergedResult } from "../../src/gpx/exportMerged";
import { parseGpx, parseGpxBytes } from "../../src/gpx/parse";
import { toDomainDocument } from "../../src/gpx/toDomain";
import type { LoadedGpxFile } from "../../src/app/sessionReducer";

function loaded(id: string, name: string, xml: string): LoadedGpxFile {
  const parsed = parseGpx(xml);
  if (!parsed.ok) throw new Error(parsed.diagnostics.map((item) => item.message).join("; "));
  return { id, name, path: `/chosen/${name}`, status: "ready", source: parsed.document, document: toDomainDocument(id, parsed.document), diagnostics: parsed.diagnostics };
}

describe("merged GPX export", () => {
  it("writes one merged track while retaining source metadata and extension subtrees", () => {
    const xml = readFileSync(resolve("tests/fixtures/gpx/gpx-1.1-extensions.gpx"), "utf8");
    const file = loaded("doc", "extended.gpx", xml);
    const merged = mergeDocumentTracks([file.document]);
    if (merged === null) throw new Error("Expected a merged track.");
    const resultTrack = { ...merged, segments: merged.segments.map((segment) => ({ ...segment, points: segment.points.slice(0, 1) })) };
    const bytes = serializeMergedResult([file], resultTrack);
    const text = new TextDecoder().decode(bytes);
    const reparsed = parseGpxBytes(bytes);

    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.projection).toMatchObject({ version: "1.1", creator: "Track Cleaner compatibility corpus", metadata: { name: "Merged Track", description: "Merged from 1 tracks" } });
    expect(reparsed.document.projection.waypoints).toHaveLength(1);
    expect(reparsed.document.projection.routes).toHaveLength(1);
    expect(reparsed.document.projection.tracks).toHaveLength(1);
    expect(reparsed.document.projection.tracks[0]?.segments[0]?.points).toHaveLength(1);
    expect(text).toContain("<vendor:document");
    expect(text).toContain("<gpxx:TrackExtension>");
    expect(text).toContain("<gpxtpx:TrackPointExtension>");
    expect(text).not.toContain("-2.75");
  });

  it("renames colliding imported namespace prefixes deterministically", () => {
    const first = loaded("first", "first.gpx", `<?xml version="1.0"?><gpx version="1.1" creator="one" xmlns="http://www.topografix.com/GPX/1/1" xmlns:vendor="urn:one"><metadata><name>Primary</name></metadata><trk><extensions><vendor:first/></extensions><trkseg><trkpt lat="1" lon="1"/></trkseg></trk></gpx>`);
    const second = loaded("second", "second.gpx", `<?xml version="1.0"?><gpx version="1.1" creator="two" xmlns="http://www.topografix.com/GPX/1/1" xmlns:vendor="urn:two"><wpt lat="2" lon="2"><extensions><vendor:waypoint/></extensions></wpt><trk><extensions><vendor:second/></extensions><trkseg><trkpt lat="2" lon="2"><extensions><vendor:point code="x"/></extensions></trkpt></trkseg></trk><extensions><vendor:root/></extensions></gpx>`);
    const merged = mergeDocumentTracks([first.document, second.document]);
    if (merged === null) throw new Error("Expected a merged track.");
    const text = new TextDecoder().decode(serializeMergedResult([first, second], merged));
    const reparsed = parseGpx(text);

    expect(text).toContain('xmlns:vendor="urn:one"');
    expect(text).toContain('xmlns:vendor_2="urn:two"');
    expect(text).toContain("<vendor_2:point");
    expect(text).toContain("<vendor_2:waypoint");
    expect(text).toContain("<vendor_2:root");
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.document.projection.tracks).toHaveLength(1);
      expect(reparsed.document.projection.tracks[0]?.segments).toHaveLength(2);
      expect(reparsed.document.projection.waypoints).toHaveLength(1);
    }
  });

  it("exports flattened source points as one segment while retaining point extensions", () => {
    const first = loaded("first", "first.gpx", `<?xml version="1.0"?><gpx version="1.1" creator="one" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="1" lon="1"><time>2026-01-01T00:00:00Z</time></trkpt></trkseg></trk></gpx>`);
    const second = loaded("second", "second.gpx", `<?xml version="1.0"?><gpx version="1.1" creator="two" xmlns="http://www.topografix.com/GPX/1/1" xmlns:vendor="urn:two"><trk><trkseg><trkpt lat="1.001" lon="1"><time>2026-01-01T01:00:00Z</time><extensions><vendor:data/></extensions></trkpt></trkseg></trk></gpx>`);
    const merged = mergeDocumentTracks([first.document, second.document], false);
    if (merged === null) throw new Error("Expected a merged track.");
    const bytes = serializeMergedResult([first, second], merged);
    const text = new TextDecoder().decode(bytes);
    const reparsed = parseGpxBytes(bytes);

    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.projection.tracks[0]?.segments).toHaveLength(1);
    expect(reparsed.document.projection.tracks[0]?.segments[0]?.points).toHaveLength(2);
    expect(text).toContain("<vendor:data");
  });

  it("exports the compatible mixed-version corpus to reparsable UTF-8", () => {
    const names = ["gpx-1.1-extensions.gpx", "gpx-1.0-metadata-routes.gpx", "edge-values.gpx", "loop-semantics.gpx"];
    const files = names.map((name, index) => loaded(`doc-${index}`, name, readFileSync(resolve("tests/fixtures/gpx", name), "utf8")));
    const merged = mergeDocumentTracks(files.map((file) => file.document));
    if (merged === null) throw new Error("Expected a merged track.");
    const bytes = serializeMergedResult(files, merged);
    const parsed = parseGpxBytes(bytes);
    expect(new TextDecoder().decode(bytes)).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.projection.tracks).toHaveLength(1);
      expect(parsed.document.projection.tracks[0]?.segments.length).toBe(merged.segments.length);
    }
  });
});
