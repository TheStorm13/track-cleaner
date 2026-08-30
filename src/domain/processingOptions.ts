export interface ProcessingOptions {
  readonly simplifyDistanceMetres: number;
  readonly minimumLoopLengthMetres: number;
  readonly maximumLoopLengthMetres: number;
  readonly loopClosureThresholdMetres: number;
}

export const DEFAULT_PROCESSING_OPTIONS: ProcessingOptions = {
  simplifyDistanceMetres: 10,
  minimumLoopLengthMetres: 50,
  maximumLoopLengthMetres: 1000,
  loopClosureThresholdMetres: 25,
};

export type ProcessingOptionName = keyof ProcessingOptions;

export interface ProcessingOptionIssue {
  readonly field: ProcessingOptionName;
  readonly message: string;
}

export type ProcessingOptionsValidation =
  | { readonly ok: true; readonly value: ProcessingOptions }
  | { readonly ok: false; readonly issues: readonly ProcessingOptionIssue[] };

export function validateProcessingOptions(options: ProcessingOptions): ProcessingOptionsValidation {
  const issues: ProcessingOptionIssue[] = [];
  for (const [field, value] of Object.entries(options) as [ProcessingOptionName, number][]) {
    if (!Number.isFinite(value)) {
      issues.push({ field, message: "Value must be finite." });
    } else if (value < 0) {
      issues.push({ field, message: "Value must not be negative." });
    }
  }

  if (
    Number.isFinite(options.maximumLoopLengthMetres) &&
    options.maximumLoopLengthMetres === 0
  ) {
    issues.push({ field: "maximumLoopLengthMetres", message: "Maximum length must be positive." });
  }
  if (
    Number.isFinite(options.loopClosureThresholdMetres) &&
    options.loopClosureThresholdMetres === 0
  ) {
    issues.push({
      field: "loopClosureThresholdMetres",
      message: "Closure threshold must be positive.",
    });
  }
  if (options.minimumLoopLengthMetres > options.maximumLoopLengthMetres) {
    issues.push({
      field: "minimumLoopLengthMetres",
      message: "Minimum loop length must not exceed maximum loop length.",
    });
  }

  return issues.length === 0 ? { ok: true, value: { ...options } } : { ok: false, issues };
}
