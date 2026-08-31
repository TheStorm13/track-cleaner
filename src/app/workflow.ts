import { mergeDocumentTracks } from "../domain/merge";
import { cutSelectedLoops } from "../domain/cut";
import type { DetectedLoop, LoopId } from "../domain/model";
import { validateProcessingOptions, type ProcessingOptions } from "../domain/processingOptions";
import { simplifyTrack } from "../domain/simplify";
import { sortDocumentsNewestFirst } from "../domain/sortDocuments";
import { parseGpxBytes } from "../gpx/parse";
import { serializeMergedResult } from "../gpx/exportMerged";
import { toDomainDocument } from "../gpx/toDomain";
import { displayNameFromPath, type NativeExportAccess, type NativeFileAccess } from "../platform/files";
import { toLoopDetectionPayload, type LoopDetectionPayload } from "../workers/protocol";
import type { LoopDetectionProgress } from "../workers/loopDetectorClient";
import type { AppError, LoadedGpxFile, ProcessingResult, SessionFile } from "./sessionReducer";

export interface LoopAnalysis {
  analyze(
    payload: LoopDetectionPayload,
    onProgress: (progress: LoopDetectionProgress) => void,
  ): Promise<readonly DetectedLoop[]>;
}

function technicalDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function openAndReadGpxFiles(
  files: NativeFileAccess,
): Promise<readonly SessionFile[] | null> {
  const paths = await files.selectGpxFiles();
  if (paths === null) {
    return null;
  }

  const loaded: SessionFile[] = [];
  for (const [index, path] of paths.entries()) {
    const id = `document-${index + 1}`;
    const name = displayNameFromPath(path);
    let bytes: Uint8Array;
    try {
      bytes = await files.readSelectedFile(path);
    } catch (error) {
      loaded.push({
        id,
        path,
        name,
        status: "error",
        code: "FILE_READ_ERROR",
        message: "Не удалось прочитать файл.",
        technicalDetail: technicalDetail(error),
        diagnostics: [],
      });
      continue;
    }

    const parsed = parseGpxBytes(bytes);
    if (!parsed.ok) {
      loaded.push({
        id,
        path,
        name,
        status: "error",
        code: "GPX_PARSE_ERROR",
        message: parsed.diagnostics[0]?.message ?? "Файл не является корректным GPX.",
        diagnostics: parsed.diagnostics,
      });
      continue;
    }
    loaded.push({
      id,
      path,
      name,
      status: "ready",
      source: parsed.document,
      document: toDomainDocument(id, parsed.document),
      diagnostics: parsed.diagnostics,
    });
  }
  return loaded;
}

export async function processLoadedFiles(
  files: readonly LoadedGpxFile[],
  options: ProcessingOptions,
  detector: LoopAnalysis,
  onProgress: (progress: LoopDetectionProgress) => void,
): Promise<ProcessingResult> {
  const validation = validateProcessingOptions(options);
  if (!validation.ok) {
    throw new Error("Processing options are invalid.");
  }
  const sorted = sortDocumentsNewestFirst(files.map((file) => file.document));
  const mergedTrack = mergeDocumentTracks(sorted, validation.value.preserveSegmentStructure);
  if (mergedTrack === null || mergedTrack.segments.length === 0) {
    throw new Error("The selected files contain no track segments to analyze.");
  }
  const simplifiedTrack = simplifyTrack(mergedTrack, validation.value.simplifyDistanceMetres);
  const loops = await detector.analyze(
    {
      segments: toLoopDetectionPayload(simplifiedTrack),
      options: validation.value,
    },
    onProgress,
  );
  return { mergedTrack, simplifiedTrack, loops };
}

export type ExportOutcome =
  | { readonly status: "cancelled" }
  | { readonly status: "saved"; readonly path: string; readonly name: string }
  | { readonly status: "error"; readonly error: AppError };

export function suggestedExportName(files: readonly LoadedGpxFile[]): string {
  if (files.length !== 1) return "merged-tracks-cleaned.gpx";
  const name = files[0]?.name ?? "track.gpx";
  const stem = name.replace(/\.gpx$/i, "") || "track";
  return `${stem}-cleaned.gpx`;
}

export async function saveProcessingResult(
  files: readonly LoadedGpxFile[],
  result: ProcessingResult,
  selectedLoopIds: ReadonlySet<LoopId>,
  access: NativeExportAccess,
): Promise<ExportOutcome> {
  let path: string | null;
  try {
    path = await access.selectSavePath(suggestedExportName(files));
  } catch (error) {
    return { status: "error", error: { code: "EXPORT_ERROR", message: "Не удалось открыть окно сохранения. Попробуйте ещё раз.", technicalDetail: technicalDetail(error) } };
  }
  if (path === null) return { status: "cancelled" };
  const normalizedTarget = path.replaceAll("\\", "/").toLowerCase();
  if (files.some((file) => file.path.replaceAll("\\", "/").toLowerCase() === normalizedTarget)) {
    return { status: "error", error: { code: "EXPORT_ERROR", message: "Выберите другое имя файла. Исходные GPX-файлы не перезаписываются.", technicalDetail: `Путь сохранения совпадает с исходным: ${path}` } };
  }
  try {
    const finalTrack = cutSelectedLoops(result.simplifiedTrack, result.loops, selectedLoopIds).track;
    const bytes = serializeMergedResult(files, finalTrack);
    await access.writeSelectedFile(path, bytes);
    return { status: "saved", path, name: displayNameFromPath(path) };
  } catch (error) {
    return { status: "error", error: { code: "EXPORT_ERROR", message: "Не удалось сохранить GPX-файл. Выберите другое место или попробуйте ещё раз.", technicalDetail: `${path}: ${technicalDetail(error)}` } };
  }
}
