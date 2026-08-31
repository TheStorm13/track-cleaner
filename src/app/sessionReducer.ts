import type { DetectedLoop, DomainDocument, LoopId, MergedTrack } from "../domain/model";
import {
  DEFAULT_PROCESSING_OPTIONS,
  type NumericProcessingOptionName,
  type ProcessingOptionIssue,
  type ProcessingOptions,
} from "../domain/processingOptions";
import type { GpxDiagnostic } from "../gpx/validate";
import type { GpxDocument } from "../gpx/model";

export interface LoadedGpxFile {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly status: "ready";
  readonly source: GpxDocument;
  readonly document: DomainDocument;
  readonly diagnostics: readonly GpxDiagnostic[];
}

export interface FailedGpxFile {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly status: "error";
  readonly code: "FILE_READ_ERROR" | "GPX_PARSE_ERROR";
  readonly message: string;
  readonly technicalDetail?: string;
  readonly diagnostics: readonly GpxDiagnostic[];
}

export type SessionFile = LoadedGpxFile | FailedGpxFile;

export interface AppError {
  readonly code: "FILE_READ_ERROR" | "GPX_PARSE_ERROR" | "INVALID_GPX" | "PROCESSING_ERROR" | "EXPORT_ERROR";
  readonly message: string;
  readonly technicalDetail: string;
}

export interface ProcessingResult {
  readonly mergedTrack: MergedTrack;
  readonly simplifiedTrack: MergedTrack;
  readonly loops: readonly DetectedLoop[];
}

export type SessionPhase = "initial" | "loading" | "ready" | "processing" | "review" | "exporting" | "completed";

export interface SessionState {
  readonly phase: SessionPhase;
  readonly files: readonly SessionFile[];
  readonly options: ProcessingOptions;
  readonly optionIssues: readonly ProcessingOptionIssue[];
  readonly progress: { readonly completed: number; readonly total: number } | null;
  readonly result: ProcessingResult | null;
  readonly selectedLoopIds: ReadonlySet<LoopId>;
  readonly error: AppError | null;
  readonly lastExport: { readonly path: string; readonly name: string } | null;
}

export const initialSessionState: SessionState = {
  phase: "initial",
  files: [],
  options: DEFAULT_PROCESSING_OPTIONS,
  optionIssues: [],
  progress: null,
  result: null,
  selectedLoopIds: new Set(),
  error: null,
  lastExport: null,
};

export type SessionAction =
  | { readonly type: "loading-started" }
  | { readonly type: "loading-finished"; readonly files: readonly SessionFile[] }
  | { readonly type: "loading-failed"; readonly error: AppError }
  | { readonly type: "option-changed"; readonly field: NumericProcessingOptionName; readonly value: number }
  | { readonly type: "segment-structure-changed"; readonly value: boolean }
  | { readonly type: "validation-failed"; readonly issues: readonly ProcessingOptionIssue[] }
  | { readonly type: "processing-started"; readonly options: ProcessingOptions }
  | { readonly type: "processing-progress"; readonly completed: number; readonly total: number }
  | { readonly type: "processing-finished"; readonly result: ProcessingResult }
  | { readonly type: "processing-cancelled" }
  | { readonly type: "processing-failed"; readonly error: AppError }
  | { readonly type: "loop-toggled"; readonly id: LoopId }
  | { readonly type: "export-started" }
  | { readonly type: "export-cancelled" }
  | { readonly type: "export-completed"; readonly path: string; readonly name: string }
  | { readonly type: "export-failed"; readonly error: AppError }
  | { readonly type: "file-removed"; readonly id: string };

function phaseForFiles(files: readonly SessionFile[]): SessionPhase {
  return files.some((file) => file.status === "ready") ? "ready" : "initial";
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "loading-started":
      return { ...state, phase: "loading", error: null, result: null, progress: null, selectedLoopIds: new Set(), lastExport: null };
    case "loading-finished":
      return {
        ...state,
        phase: phaseForFiles(action.files),
        files: action.files,
        error: action.files.length === 0 ? { code: "INVALID_GPX", message: "GPX-файлы не выбраны.", technicalDetail: "В выбранном наборе нет файлов." } : null,
      };
    case "loading-failed":
      return { ...state, phase: phaseForFiles(state.files), error: action.error };
    case "option-changed":
      return {
        ...state,
        options: { ...state.options, [action.field]: action.value },
        optionIssues: state.optionIssues.filter((issue) => issue.field !== action.field),
      };
    case "segment-structure-changed":
      return {
        ...state,
        options: { ...state.options, preserveSegmentStructure: action.value },
      };
    case "validation-failed":
      return { ...state, optionIssues: action.issues };
    case "processing-started":
      return {
        ...state,
        phase: "processing",
        options: action.options,
        optionIssues: [],
        progress: { completed: 0, total: 0 },
        selectedLoopIds: new Set(),
        error: null,
        lastExport: null,
      };
    case "processing-progress":
      return { ...state, progress: { completed: action.completed, total: action.total } };
    case "processing-finished":
      return { ...state, phase: "review", progress: null, result: action.result, selectedLoopIds: new Set() };
    case "processing-cancelled":
      return { ...state, phase: state.result === null ? phaseForFiles(state.files) : "review", progress: null, error: null };
    case "processing-failed":
      return { ...state, phase: state.result === null ? phaseForFiles(state.files) : "review", progress: null, error: action.error };
    case "loop-toggled": {
      const selectedLoopIds = new Set(state.selectedLoopIds);
      if (selectedLoopIds.has(action.id)) selectedLoopIds.delete(action.id);
      else selectedLoopIds.add(action.id);
      return { ...state, selectedLoopIds };
    }
    case "export-started":
      return { ...state, phase: "exporting", error: null };
    case "export-cancelled":
      return { ...state, phase: "review" };
    case "export-completed":
      return { ...state, phase: "completed", lastExport: { path: action.path, name: action.name }, error: null };
    case "export-failed":
      return { ...state, phase: "review", error: action.error };
    case "file-removed": {
      const files = state.files.filter((file) => file.id !== action.id);
      return { ...state, files, phase: phaseForFiles(files), result: null, selectedLoopIds: new Set(), error: null, lastExport: null };
    }
  }
}
