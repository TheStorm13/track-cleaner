import { describe, expect, it, vi } from "vitest";

import {
  LoopDetectionCancelledError,
  LoopDetectorClient,
  type WorkerLike,
} from "../../src/workers/loopDetectorClient";
import type { LoopWorkerRequest, LoopWorkerResponse } from "../../src/workers/protocol";

class FakeWorker implements WorkerLike {
  readonly requests: LoopWorkerRequest[] = [];
  terminated = false;
  private readonly messageListeners = new Set<(event: MessageEvent<unknown>) => void>();
  private readonly errorListeners = new Set<(event: ErrorEvent) => void>();

  postMessage(message: LoopWorkerRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  addEventListener(
    type: "message" | "error",
    listener: ((event: MessageEvent<unknown>) => void) | ((event: ErrorEvent) => void),
  ): void {
    if (type === "message") {
      this.messageListeners.add(listener as (event: MessageEvent<unknown>) => void);
    } else {
      this.errorListeners.add(listener as (event: ErrorEvent) => void);
    }
  }

  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  removeEventListener(
    type: "message" | "error",
    listener: ((event: MessageEvent<unknown>) => void) | ((event: ErrorEvent) => void),
  ): void {
    if (type === "message") {
      this.messageListeners.delete(listener as (event: MessageEvent<unknown>) => void);
    } else {
      this.errorListeners.delete(listener as (event: ErrorEvent) => void);
    }
  }

  emit(message: LoopWorkerResponse): void {
    for (const listener of this.messageListeners) {
      listener(new MessageEvent("message", { data: message }));
    }
  }
}

const payload = {
  segments: [],
  options: {
    minimumLoopLengthMetres: 50,
    maximumLoopLengthMetres: 1000,
    loopClosureThresholdMetres: 25,
  },
} as const;

describe("LoopDetectorClient", () => {
  it("keeps one persistent worker and ignores stale/non-monotonic messages", async () => {
    const worker = new FakeWorker();
    const progress: number[] = [];
    const client = new LoopDetectorClient(() => worker);
    const promise = client.analyze(payload, (value) => progress.push(value.completed));
    const jobId = worker.requests[0]?.jobId;
    expect(jobId).toBe("job-1");

    worker.emit({ type: "progress", jobId: "stale-job", completed: 9, total: 10 });
    worker.emit({ type: "progress", jobId: "job-1", completed: 2, total: 10 });
    worker.emit({ type: "progress", jobId: "job-1", completed: 1, total: 10 });
    worker.emit({ type: "result", jobId: "job-1", loops: [] });

    await expect(promise).resolves.toEqual([]);
    expect(progress).toEqual([2]);
    expect(worker.terminated).toBe(false);
  });

  it("cooperatively cancels and successfully restarts on the persistent worker", async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const client = new LoopDetectorClient(() => worker, 50);
    const first = client.analyze(payload);
    client.cancelActive();
    expect(worker.requests.at(-1)).toEqual({ type: "cancel", jobId: "job-1" });
    worker.emit({ type: "cancelled", jobId: "job-1" });
    await expect(first).rejects.toBeInstanceOf(LoopDetectionCancelledError);

    const second = client.analyze(payload);
    worker.emit({ type: "result", jobId: "job-2", loops: [] });
    await expect(second).resolves.toEqual([]);
    expect(worker.terminated).toBe(false);
    vi.useRealTimers();
  });

  it("terminates an unresponsive worker and lazily creates a replacement", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const client = new LoopDetectorClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    }, 50);
    const first = client.analyze(payload);
    const firstRejection = expect(first).rejects.toBeInstanceOf(LoopDetectionCancelledError);
    client.cancelActive();
    await vi.advanceTimersByTimeAsync(50);
    await firstRejection;
    expect(workers[0]?.terminated).toBe(true);

    const second = client.analyze(payload);
    expect(workers).toHaveLength(2);
    workers[1]?.emit({ type: "result", jobId: "job-2", loops: [] });
    await expect(second).resolves.toEqual([]);
    vi.useRealTimers();
  });

  it("replaces an active job immediately and rejects its stale promise", async () => {
    const workers: FakeWorker[] = [];
    const client = new LoopDetectorClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    });
    const first = client.analyze(payload);
    const second = client.analyze(payload);
    await expect(first).rejects.toBeInstanceOf(LoopDetectionCancelledError);
    expect(workers[0]?.terminated).toBe(true);
    workers[1]?.emit({ type: "result", jobId: "job-2", loops: [] });
    await expect(second).resolves.toEqual([]);
  });
});
