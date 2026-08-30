import type { DetectedLoop, MergedTrack } from "../domain/model";
import type { ProcessingOptions } from "../domain/processingOptions";

export type JobId = string;

export interface WorkerPoint {
  readonly id: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface WorkerSegment {
  readonly id: string;
  readonly points: readonly WorkerPoint[];
}

export interface LoopDetectionPayload {
  readonly segments: readonly WorkerSegment[];
  readonly options: Pick<
    ProcessingOptions,
    "minimumLoopLengthMetres" | "maximumLoopLengthMetres" | "loopClosureThresholdMetres"
  >;
}

export type LoopWorkerRequest =
  | { readonly type: "analyze"; readonly jobId: JobId; readonly payload: LoopDetectionPayload }
  | { readonly type: "cancel"; readonly jobId: JobId };

export type LoopWorkerResponse =
  | {
      readonly type: "progress";
      readonly jobId: JobId;
      readonly completed: number;
      readonly total: number;
    }
  | {
      readonly type: "result";
      readonly jobId: JobId;
      readonly loops: readonly DetectedLoop[];
    }
  | { readonly type: "cancelled"; readonly jobId: JobId }
  | {
      readonly type: "error";
      readonly jobId: JobId;
      readonly code: "INVALID_REQUEST" | "DETECTION_FAILED";
      readonly safeMessage: string;
      readonly diagnostic: string;
    };

export function toLoopDetectionPayload(track: MergedTrack): readonly WorkerSegment[] {
  return track.segments.map((segment) => ({
    id: segment.id,
    points: segment.points.map((point) => ({
      id: point.id,
      latitude: point.latitude,
      longitude: point.longitude,
    })),
  }));
}

export function isLoopWorkerResponse(value: unknown): value is LoopWorkerResponse {
  if (typeof value !== "object" || value === null || !("type" in value) || !("jobId" in value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.jobId !== "string") {
    return false;
  }
  if (candidate.type === "progress") {
    return typeof candidate.completed === "number" && typeof candidate.total === "number";
  }
  if (candidate.type === "result") {
    return Array.isArray(candidate.loops);
  }
  if (candidate.type === "cancelled") {
    return true;
  }
  return (
    candidate.type === "error" &&
    (candidate.code === "INVALID_REQUEST" || candidate.code === "DETECTION_FAILED") &&
    typeof candidate.safeMessage === "string" &&
    typeof candidate.diagnostic === "string"
  );
}
