# Loop detection worker protocol

Status: implemented by migration Stage 5, 30 August 2026.

The loop detector runs through one lazily created persistent module Web Worker. `src/workers/protocol.ts` owns the structured-clone-safe contract, `loopDetectionRunner.ts` owns cooperative execution, `loop-detector.worker.ts` owns worker-scope messaging, and `loopDetectorClient.ts` owns application-thread lifecycle and stale-message protection.

## Messages

Application to worker:

- `analyze { jobId, payload }` — ordered segments containing only segment id and point id/latitude/longitude plus loop options.
- `cancel { jobId }` — requests cooperative cancellation of the matching job.

Worker to application:

- `progress { jobId, completed, total }` — completed outer start-index iterations; monotonic and real, not elapsed-time estimation.
- `result { jobId, loops }` — deterministic Stage 4 loop ranges.
- `cancelled { jobId }` — confirms that no partial result will be used.
- `error { jobId, code, safeMessage, diagnostic }` — separates user-safe text from technical details.

XML trees, DOM nodes, elevation, timestamps and extensions never cross the worker boundary. The initial payload uses ordinary structured-clone arrays; typed arrays remain a profiling-driven option.

## Lifecycle and cancellation

The client creates the worker on first analysis and reuses it after results and cooperative cancellation. At most one job is visible to the client. Starting a replacement job rejects the previous promise, terminates its worker immediately, and starts cleanly with a new job id. Responses with another job id are ignored.

The runner processes one Stage 4 outer iteration at a time and yields to the worker event loop after a bounded batch. This is necessary because a synchronous worker loop cannot receive its own cancel message until it yields. If cooperative cancellation does not acknowledge within 250 ms, the client terminates the worker; the next analysis recreates it lazily.

The pure detector’s candidate ordering, strict thresholds, overlap semantics and result order are unchanged. The worker runner delegates each outer iteration to the same pure `detectLoopFromStartIndex` function used by synchronous Stage 4 detection.

## Verification boundary

Runner tests compare worker execution with the pure detector, check real monotonic progress, and cancel after a yield. Client integration tests use the Worker message/event surface to verify persistence, stale/non-monotonic message rejection, cooperative cancellation, forced termination, replacement jobs and restart. Vite 8’s recommended static `new Worker(new URL(..., import.meta.url), { type: "module" })` form is used so Stage 6 can import the client without custom bundler configuration.

No React/session workflow consumes the worker yet. That integration belongs to Stage 6.
