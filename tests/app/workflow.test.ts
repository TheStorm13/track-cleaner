import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { processLoadedFiles, openAndReadGpxFiles, saveProcessingResult, suggestedExportName, type LoopAnalysis } from "../../src/app/workflow";
import { DEFAULT_PROCESSING_OPTIONS } from "../../src/domain/processingOptions";
import type { NativeFileAccess } from "../../src/platform/files";
import type { NativeExportAccess } from "../../src/platform/files";

const fixtureDirectory = resolve("tests/fixtures/gpx");

describe("native open/read workflow", () => {
  it("treats dialog cancellation as no result", async () => {
    const access: NativeFileAccess = { selectGpxFiles: vi.fn().mockResolvedValue(null), readSelectedFile: vi.fn() };
    await expect(openAndReadGpxFiles(access)).resolves.toBeNull();
    expect(access.readSelectedFile).not.toHaveBeenCalled();
  });

  it("keeps valid files when another file cannot be parsed or read", async () => {
    const valid = new Uint8Array(await readFile(resolve(fixtureDirectory, "loop-semantics.gpx")));
    const malformed = new Uint8Array(await readFile(resolve(fixtureDirectory, "malformed.gpx")));
    const access: NativeFileAccess = {
      selectGpxFiles: vi.fn().mockResolvedValue(["/chosen/good.gpx", "/chosen/bad.gpx", "/chosen/missing.gpx"]),
      readSelectedFile: vi.fn(async (path: string) => {
        if (path.endsWith("good.gpx")) return valid;
        if (path.endsWith("bad.gpx")) return malformed;
        throw new Error("Access denied");
      }),
    };
    const files = await openAndReadGpxFiles(access);
    expect(files?.map((file) => [file.name, file.status])).toEqual([["good.gpx", "ready"], ["bad.gpx", "error"], ["missing.gpx", "error"]]);
    expect(files?.[1]).toMatchObject({ code: "GPX_PARSE_ERROR" });
    expect(files?.[2]).toMatchObject({ code: "FILE_READ_ERROR" });
  });

  it("runs merge, simplify and worker analysis to a review result", async () => {
    const bytes = new Uint8Array(await readFile(resolve(fixtureDirectory, "loop-semantics.gpx")));
    const access: NativeFileAccess = { selectGpxFiles: vi.fn().mockResolvedValue(["/chosen/loop.gpx"]), readSelectedFile: vi.fn().mockResolvedValue(bytes) };
    const files = await openAndReadGpxFiles(access);
    const ready = files?.filter((file) => file.status === "ready") ?? [];
    const detector: LoopAnalysis = { analyze: vi.fn().mockResolvedValue([]) };
    const result = await processLoadedFiles(ready, DEFAULT_PROCESSING_OPTIONS, detector, vi.fn());
    expect(result.mergedTrack.segments).toHaveLength(1);
    expect(result.mergedTrack.segments[0]?.source).toBeNull();
    expect(result.simplifiedTrack.segments).toHaveLength(1);
    expect(detector.analyze).toHaveBeenCalledOnce();
  });

  it("suggests names and treats Save As cancellation as neutral", async () => {
    expect(suggestedExportName([])).toBe("merged-tracks-cleaned.gpx");
    const access: NativeExportAccess = { selectSavePath: vi.fn().mockResolvedValue(null), writeSelectedFile: vi.fn() };
    const outcome = await saveProcessingResult([], { mergedTrack: { id: "merged-track", name: "Merged Track", description: "Merged from 0 tracks", sourceDocumentIds: [], segments: [] }, simplifiedTrack: { id: "merged-track", name: "Merged Track", description: "Merged from 0 tracks", sourceDocumentIds: [], segments: [] }, loops: [] }, new Set(), access);
    expect(outcome).toEqual({ status: "cancelled" });
    expect(access.writeSelectedFile).not.toHaveBeenCalled();
  });

  it("never overwrites a selected source and reports write failures safely", async () => {
    const bytes = new Uint8Array(await readFile(resolve(fixtureDirectory, "loop-semantics.gpx")));
    const openAccess: NativeFileAccess = { selectGpxFiles: vi.fn().mockResolvedValue(["/chosen/loop.gpx"]), readSelectedFile: vi.fn().mockResolvedValue(bytes) };
    const files = (await openAndReadGpxFiles(openAccess))?.filter((file) => file.status === "ready") ?? [];
    const result = await processLoadedFiles(files, DEFAULT_PROCESSING_OPTIONS, { analyze: vi.fn().mockResolvedValue([]) }, vi.fn());
    const overwrite: NativeExportAccess = { selectSavePath: vi.fn().mockResolvedValue("\\CHOSEN\\LOOP.GPX"), writeSelectedFile: vi.fn() };
    const blocked = await saveProcessingResult(files, result, new Set(), overwrite);
    expect(blocked).toMatchObject({ status: "error", error: { code: "EXPORT_ERROR" } });
    expect(overwrite.writeSelectedFile).not.toHaveBeenCalled();

    const failing: NativeExportAccess = { selectSavePath: vi.fn().mockResolvedValue("/output/cleaned.gpx"), writeSelectedFile: vi.fn().mockRejectedValue(new Error("read-only target")) };
    const failed = await saveProcessingResult(files, result, new Set(), failing);
    expect(failed).toMatchObject({ status: "error", error: { message: "Не удалось сохранить GPX-файл. Выберите другое место или попробуйте ещё раз." } });
  });
});
