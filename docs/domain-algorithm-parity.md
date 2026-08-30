# Stage 4 domain algorithm parity

Status: implemented, 30 August 2026.

The framework-independent modules in `src/domain/` port the useful Python processing behavior without React, Tauri, Leaflet, XML parser, or worker dependencies. The GPX adapter in `src/gpx/toDomain.ts` is the sole Stage 4 bridge from the source-preserving projection to algorithm data.

## Preserved behavior

- Documents sort by earliest valid track-point instant, newest first. Missing-time documents retain the legacy effective priority ahead of dated documents, but their relative order is now deterministic and stable instead of depending on repeated `now()` calls.
- Merge creates one `Merged Track`, uses the legacy `Merged from N tracks` description where `N` is the document count, and appends every track segment in document/track/segment order without joining segment point arrays.
- All distance calculations use the two-dimensional Haversine formula with Earth radius exactly 6,371,000 metres and no rounding.
- Simplification is the legacy greedy radial-distance filter, not Douglas–Peucker. It compares to the last retained point, keeps ordinary points at `>=` threshold, and always keeps the first, last, and first maximum by legacy `(elevation ?? 0)` semantics. Empty segments are discarded.
- Loop candidates use inclusive ranges. Closure and minimum length are strict (`<`, `>`); maximum length is inclusive (`<=`). Enumeration is increasing start then end, with the first accepted non-overlapping range per start.

## Intentional fixes required by product decisions

- Each source segment is detected independently. Loops cannot cross segment boundaries.
- Results are deterministic and carry stable loop, segment, and endpoint identities plus inclusive indexes and measured distances.
- Cutting uses selected loop ranges in their source segment. It does not globally delete unrelated points with equal latitude, longitude and elevation.
- Processing options reject non-finite, negative, zero-only invalid bounds and inverted loop ranges instead of accepting `NaN`/infinity or failing later.
- The broken point-per-process dispatch and mode-2 off-by-one are not represented in the pure contract.

## Export preparation boundary

`prepareTrackExport` produces ordered segment/point source references and removed source-node identities grouped by source document. It performs no XML or filesystem work. This keeps algorithms testable and gives the later export workflow enough identity information to transform source-preserving XML without using coordinates as identity.

Multi-document XML root construction, namespace-prefix conflict resolution and final serialization remain export-adapter work. The preparation retains every source document id so routes, waypoints, metadata, namespaces and extensions remain available to that adapter; the domain track never becomes the canonical GPX document.

## Complexity

Sorting is `O(D log D)` after scanning points. Merge, simplification, cutting and export preparation are linear in their traversed data. The loop detector intentionally preserves the accepted legacy search semantics, including its worst-case cubic overlap-check behavior. It is pure and synchronous here but is not connected to React; Stage 5 must run it through the approved persistent Web Worker before application integration.
