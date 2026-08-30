/// <reference lib="webworker" />

import { runLoopDetectionJob } from "./loopDetectionRunner";
import type { JobId, LoopWorkerRequest, LoopWorkerResponse } from "./protocol";

const workerScope = self as DedicatedWorkerGlobalScope;
const cancelledJobs = new Set<JobId>();
let activeJobId: JobId | null = null;

function respond(message: LoopWorkerResponse): void {
  workerScope.postMessage(message);
}

async function analyze(request: Extract<LoopWorkerRequest, { type: "analyze" }>): Promise<void> {
  activeJobId = request.jobId;
  cancelledJobs.delete(request.jobId);
  try {
    const result = await runLoopDetectionJob(request.payload, {
      isCancelled: () => cancelledJobs.has(request.jobId) || activeJobId !== request.jobId,
      onProgress: (completed, total) => {
        respond({ type: "progress", jobId: request.jobId, completed, total });
      },
    });
    if (result.status === "cancelled") {
      respond({ type: "cancelled", jobId: request.jobId });
    } else if (activeJobId === request.jobId) {
      respond({ type: "result", jobId: request.jobId, loops: result.loops });
    }
  } catch (error) {
    respond({
      type: "error",
      jobId: request.jobId,
      code: "DETECTION_FAILED",
      safeMessage: "Loop detection did not complete.",
      diagnostic: error instanceof Error ? error.message : String(error),
    });
  } finally {
    cancelledJobs.delete(request.jobId);
    if (activeJobId === request.jobId) {
      activeJobId = null;
    }
  }
}

workerScope.addEventListener("message", (event: MessageEvent<LoopWorkerRequest>) => {
  const request = event.data;
  if (request.type === "cancel") {
    cancelledJobs.add(request.jobId);
    return;
  }
  if (activeJobId !== null && activeJobId !== request.jobId) {
    cancelledJobs.add(activeJobId);
  }
  void analyze(request);
});
