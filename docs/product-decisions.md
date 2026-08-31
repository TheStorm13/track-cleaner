# Product decisions for migration

Status: accepted for implementation, 30 August 2026.

These decisions close the four product questions identified by the architecture phase and make the Stage 1 corpus actionable. They refine, but do not redesign, the accepted architecture.

## PD-001: Preserve GPX semantics beyond legacy output

The new application must semantically preserve metadata, waypoints, routes, namespace URIs, unknown elements and attributes, and extension subtrees that are not intentionally affected by processing. XML formatting, quote style, whitespace, attribute order, and namespace prefix spelling need not be byte-for-byte identical.

This intentionally improves on the Python implementation, which loses container metadata and namespace information while reconstructing GPX objects. The Stage 3 parser/serializer spike must prove this policy against the compatibility corpus before a dependency is fixed.

## PD-002: Detect and cut by source segment ranges

Loop detection operates independently inside each processing segment. By default, timestamped source segments are ordered chronologically and adjacent segments are joined only when the end-to-start distance is at most 1 km and the non-negative time gap is at most 24 hours. Undated segments and boundaries outside either threshold remain independent. When “Сохранить сегментную структуру” is enabled, every source segment remains independent and loops never cross its boundary. A detected loop has a stable processing-segment identity and inclusive point range. Cutting removes only selected ranges from the transformed track; it must not remove unrelated points merely because latitude, longitude, and elevation are equal.

The useful legacy threshold rules remain: minimum path length and closure are strict, maximum path length is inclusive, and accepted ranges may not overlap. The broken multiprocessing dispatch, mode-2 off-by-one, and global duplicate deletion are confirmed defects and are not compatibility targets.

## PD-003: Windows-first scale and network constraints

Windows is the v1 release platform. There is no claimed hard point-count limit before profiling. Stage 9 must measure the documented 10k, 50k, 100k, and 250k+ point buckets and set the supported performance budget from evidence. The architecture must not impose an artificial parser limit below those profiling buckets unless a safety limit is justified and documented.

Online map tiles are acceptable for v1; offline maps and tile caching are deferred. The default WebView2 download bootstrapper is acceptable for the first installer, so installation may require network access on machines without WebView2. GPX processing and export themselves must not require a network connection.

## PD-004: macOS release is deferred

The application code remains portable, but signed/notarized macOS packaging is not part of the Windows v1 migration acceptance. macOS release engineering becomes a separately planned stage after Windows acceptance and does not broaden Stages 2–10.
