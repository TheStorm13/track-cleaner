import type { DetectedLoop } from "../domain/model";
import {
  isLoopWorkerResponse,
  type JobId,
  type LoopDetectionPayload,
  type LoopWorkerRequest,
  type LoopWorkerResponse,
} from "./protocol";

const DEFAULT_TERMINATE_DELAY_MS = 250;

export interface WorkerLike {
  postMessage(message: LoopWorkerRequest): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
}

export type WorkerFactory = () => WorkerLike;

export interface LoopDetectionProgress {
  readonly completed: number;
  readonly total: number;
}

export class LoopDetectionCancelledError extends Error {
  constructor() {
    super("Loop detection was cancelled.");
    this.name = "LoopDetectionCancelledError";
  }
}

export class LoopDetectionWorkerError extends Error {
  readonly code: string;
  readonly diagnostic: string;

  constructor(code: string, safeMessage: string, diagnostic: string) {
    super(safeMessage);
    this.name = "LoopDetectionWorkerError";
    this.code = code;
    this.diagnostic = diagnostic;
  }
}

interface PendingJob {
  readonly jobId: JobId;
  readonly resolve: (loops: readonly DetectedLoop[]) => void;
  readonly reject: (reason: Error) => void;
  readonly onProgress: (progress: LoopDetectionProgress) => void;
  cancelTimer: ReturnType<typeof setTimeout> | null;
  lastCompleted: number;
}

function browserWorkerFactory(): WorkerLike {
  return new Worker(new URL("./loop-detector.worker.ts", import.meta.url), {
    type: "module",
    name: "gpx-loop-detector",
  });
}

export class LoopDetectorClient {
  private worker: WorkerLike | null = null;
  private pending: PendingJob | null = null;
  private nextJobNumber = 1;

  constructor(
    private readonly createWorker: WorkerFactory = browserWorkerFactory,
    private readonly terminateDelayMs = DEFAULT_TERMINATE_DELAY_MS,
  ) {}

  analyze(
    payload: LoopDetectionPayload,
    onProgress: (progress: LoopDetectionProgress) => void = () => undefined,
  ): Promise<readonly DetectedLoop[]> {
    if (this.pending !== null) {
      this.pending.reject(new LoopDetectionCancelledError());
      this.clearCancelTimer(this.pending);
      this.terminateWorker();
      this.pending = null;
    }

    const worker = this.getWorker();
    const jobId = `job-${this.nextJobNumber++}`;
    const promise = new Promise<readonly DetectedLoop[]>((resolve, reject) => {
      this.pending = {
        jobId,
        resolve,
        reject,
        onProgress,
        cancelTimer: null,
        lastCompleted: -1,
      };
    });
    worker.postMessage({ type: "analyze", jobId, payload });
    return promise;
  }

  cancelActive(): void {
    const pending = this.pending;
    if (pending === null) {
      return;
    }
    this.getWorker().postMessage({ type: "cancel", jobId: pending.jobId });
    if (pending.cancelTimer === null) {
      pending.cancelTimer = setTimeout(() => {
        if (this.pending?.jobId !== pending.jobId) {
          return;
        }
        pending.reject(new LoopDetectionCancelledError());
        this.pending = null;
        this.terminateWorker();
      }, this.terminateDelayMs);
    }
  }

  dispose(): void {
    if (this.pending !== null) {
      this.pending.reject(new LoopDetectionCancelledError());
      this.clearCancelTimer(this.pending);
      this.pending = null;
    }
    this.terminateWorker();
  }

  private readonly handleMessage = (event: MessageEvent<unknown>): void => {
    if (!isLoopWorkerResponse(event.data)) {
      return;
    }
    const message: LoopWorkerResponse = event.data;
    const pending = this.pending;
    if (pending === null || message.jobId !== pending.jobId) {
      return;
    }

    if (message.type === "progress") {
      if (message.completed >= pending.lastCompleted) {
        pending.lastCompleted = message.completed;
        pending.onProgress({ completed: message.completed, total: message.total });
      }
      return;
    }

    this.clearCancelTimer(pending);
    this.pending = null;
    if (message.type === "result") {
      pending.resolve(message.loops);
    } else if (message.type === "cancelled") {
      pending.reject(new LoopDetectionCancelledError());
    } else {
      pending.reject(
        new LoopDetectionWorkerError(message.code, message.safeMessage, message.diagnostic),
      );
    }
  };

  private readonly handleError = (event: ErrorEvent): void => {
    const pending = this.pending;
    if (pending !== null) {
      this.clearCancelTimer(pending);
      pending.reject(
        new LoopDetectionWorkerError(
          "WORKER_ERROR",
          "Loop detection worker failed.",
          event.message,
        ),
      );
      this.pending = null;
    }
    this.terminateWorker();
  };

  private getWorker(): WorkerLike {
    if (this.worker === null) {
      this.worker = this.createWorker();
      this.worker.addEventListener("message", this.handleMessage);
      this.worker.addEventListener("error", this.handleError);
    }
    return this.worker;
  }

  private terminateWorker(): void {
    if (this.worker === null) {
      return;
    }
    this.worker.removeEventListener("message", this.handleMessage);
    this.worker.removeEventListener("error", this.handleError);
    this.worker.terminate();
    this.worker = null;
  }

  private clearCancelTimer(pending: PendingJob): void {
    if (pending.cancelTimer !== null) {
      clearTimeout(pending.cancelTimer);
      pending.cancelTimer = null;
    }
  }
}
