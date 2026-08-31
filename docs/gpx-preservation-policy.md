# GPX parse, validation and serialization policy

Status: implemented by migration Stage 3, 30 August 2026.

This document fixes the XML contract proven against `tests/fixtures/gpx`. It implements ADR-002 and PD-001 without changing the later domain algorithm contract.

## Selected XML implementation

`fast-xml-parser` 5.11.1 is accepted. It is configured in `src/gpx/xml.ts` with ordered-tree mode, attributes and namespace-prefixed names retained, tag and attribute coercion disabled, whitespace retained, comments and CDATA represented explicitly, and entity processing disabled. `DOCTYPE` is rejected before parsing because the validator deliberately skips its contents and GPX does not require custom or external entities.

The canonical representation is the ordered XML tree in `GpxDocument.xmlTree`. The typed projection is derived data for application/domain use; it never replaces the source tree. Every projected track, segment and point has a deterministic per-document source-node identity. Serializer transformations address those identities, apply changes to a cloned tree, and leave unrelated unknown nodes intact.

## Supported input and validation

- GPX 1.0 with `http://www.topografix.com/GPX/1/0` and GPX 1.1 with `http://www.topografix.com/GPX/1/1`.
- UTF-8 with or without BOM and ISO-8859-1/Latin-1 when declared. Other declared encodings yield a clear decode error rather than guessing.
- Root/version/namespace validation, finite latitude/longitude with schema ranges, and presence-sensitive elevation/time projection.
- A missing `creator` is currently a warning so legacy-valid inputs can be inspected; export must supply one when producing a transformed GPX.
- Malformed XML reports parser line/column when available. One file's result is represented independently so the Stage 6 workflow can continue with other files.
- `DOCTYPE` and custom/external entities are unsupported. No parser operation performs network or filesystem access.

## Preservation and serialization

No-op parse → serialize → reparse preserves semantic element order, attributes, namespace URIs/prefixed names, metadata, waypoints, routes, tracks, segments, points, unknown elements, and extension subtrees in the corpus. Coordinate/elevation strings and timestamp lexical text stay separate from their numeric/instant projections so unchanged values retain their spelling and precision.

Serialization is semantic, not byte-for-byte. Output is always UTF-8 and begins with `<?xml version="1.0" encoding="UTF-8"?>`. Whitespace, quote style, empty-element spelling and attribute order are not API guarantees. Namespace prefix spelling is retained for copied source nodes.

Stage 8 implements the multi-document merge policy in `src/gpx/exportMerged.ts`. The first document in deterministic processing order supplies output GPX version, root namespace, creator and full metadata; name/description are intentionally replaced by `Merged Track` / `Merged from N tracks`. Secondary top-level metadata is not duplicated because GPX permits one metadata record. Waypoints, routes, unknown root children and root-extension children from every input are retained. The output contains one merged track. With segment preservation enabled, every source segment subtree is copied in processed order and filtered only by retained stable point identities. In the default smart-join mode, timestamped segments are ordered chronologically and joined into groups only across end-to-start boundaries of at most 1 km and 24 hours; every joined group becomes a new segment assembled from retained source point subtrees. Source segment-extension children contributing to that group are combined into its extensions container. Track-extension children and unknown direct track children are carried into the merged track, while conflicting standard source track fields are intentionally replaced by the merged track identity.

All root namespace declarations required by imported prefixed nodes are copied. When the same prefix names different URIs, the primary binding remains and later bindings receive deterministic suffixes such as `vendor_2`; imported element and attribute names are renamed consistently. Standard unprefixed GPX elements from secondary documents adopt the primary output GPX version/namespace. This policy avoids reconstructing retained points from a coordinate DTO and preserves their lexical coordinates, elevation, timestamps, fields and extension subtrees.

Timezone-bearing timestamps receive a normalized UTC instant for sorting while retaining their source text. Timezone-less timestamps keep `instant: null`; the application must not invent a local or UTC offset. Missing elevation differs from zero, and negative elevation is not normalized.

## Transformation boundary

Stage 3 proves a typed removal plan addressed by source-node identity. Stage 8 extends that boundary with merge/reorder/copy operations while keeping the canonical tree/projection contract rather than serializing a reduced coordinate DTO.

The parser dependency should only be replaced if new corpus evidence demonstrates a preservation or security failure. The documented fallback remains `DOMParser`/`XMLSerializer` behind the same public GPX API.
