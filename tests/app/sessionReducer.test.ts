import { describe, expect, it } from "vitest";
import { initialSessionState, sessionReducer } from "../../src/app/sessionReducer";

describe("session reducer", () => {
  it("joins source segments by default and can enable structure preservation", () => {
    expect(initialSessionState.options.preserveSegmentStructure).toBe(false);
    const state = sessionReducer(initialSessionState, { type: "segment-structure-changed", value: true });
    expect(state.options.preserveSegmentStructure).toBe(true);
  });

  it("preserves a per-file failure", () => {
    const failedFile = { id: "document-1", path: "/chosen/bad.gpx", name: "bad.gpx", status: "error" as const, code: "GPX_PARSE_ERROR" as const, message: "Malformed XML", diagnostics: [] };
    const state = sessionReducer(sessionReducer(initialSessionState, { type: "loading-started" }), { type: "loading-finished", files: [failedFile] });
    expect(state.phase).toBe("initial");
    expect(state.files).toEqual([failedFile]);
  });

  it("records option validation without entering processing", () => {
    const state = sessionReducer(initialSessionState, { type: "validation-failed", issues: [{ field: "simplifyDistanceMetres", message: "Value must not be negative." }] });
    expect(state.phase).toBe("initial");
    expect(state.optionIssues).toHaveLength(1);
  });

  it("toggles selection by stable loop id", () => {
    const selected = sessionReducer(initialSessionState, { type: "loop-toggled", id: "loop-7" });
    expect(selected.selectedLoopIds.has("loop-7")).toBe(true);
    const cleared = sessionReducer(selected, { type: "loop-toggled", id: "loop-7" });
    expect(cleared.selectedLoopIds.has("loop-7")).toBe(false);
  });

  it("keeps the current result visible while loops are searched again", () => {
    const result = { mergedTrack: { id: "merged", name: "Merged Track" as const, description: "", sourceDocumentIds: [], segments: [] }, simplifiedTrack: { id: "simplified", name: "Merged Track" as const, description: "", sourceDocumentIds: [], segments: [] }, loops: [] };
    const review = { ...initialSessionState, phase: "review" as const, result };
    const processing = sessionReducer(review, { type: "processing-started", options: initialSessionState.options });
    expect(processing.phase).toBe("processing");
    expect(processing.result).toBe(result);
    expect(sessionReducer(processing, { type: "processing-cancelled" }).phase).toBe("review");
  });

  it("returns to review after export cancellation and completes only after success", () => {
    const review = { ...initialSessionState, phase: "review" as const };
    const exporting = sessionReducer(review, { type: "export-started" });
    expect(exporting.phase).toBe("exporting");
    expect(sessionReducer(exporting, { type: "export-cancelled" }).phase).toBe("review");
    const completed = sessionReducer(exporting, { type: "export-completed", path: "/output/result.gpx", name: "result.gpx" });
    expect(completed.phase).toBe("completed");
    expect(completed.lastExport?.name).toBe("result.gpx");
  });
});
