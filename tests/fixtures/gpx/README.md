# GPX compatibility corpus

This curated corpus is the acceptance basis created in migration Stage 1. It is intentionally small enough for review and covers GPX 1.0/1.1, metadata, routes, waypoints, multiple tracks and segments, Garmin and unknown extensions, duplicate coordinates, missing/negative values, timestamp variants, malformed XML, an alternate encoding declaration, and loop/segment-boundary semantics.

`manifest.json` is the source of expected semantic facts. Later parser and algorithm stages should consume these fixtures without rewriting their expectations to match an implementation. The preservation requirement is semantic rather than byte-for-byte: formatting and prefix spelling may change, but namespace URIs, element/attribute meaning, ordering, precision-bearing source values, and unknown extension content must survive when applicable.

Run the Stage 1 verification with:

```sh
python tests/fixtures/verify_corpus.py
```

The verifier uses only the Python standard library. It checks the manifest against the XML and confirms that the malformed fixture is rejected. It does not replace the golden round-trip tests planned for Stage 3 or domain parity tests planned for Stage 4.
