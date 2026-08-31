export interface ProcessingOptions {
  readonly simplifyDistanceMetres: number;
  readonly minimumLoopLengthMetres: number;
  readonly maximumLoopLengthMetres: number;
  readonly loopClosureThresholdMetres: number;
  readonly preserveSegmentStructure: boolean;
}

export const DEFAULT_PROCESSING_OPTIONS: ProcessingOptions = {
  simplifyDistanceMetres: 10,
  minimumLoopLengthMetres: 50,
  maximumLoopLengthMetres: 1000,
  loopClosureThresholdMetres: 25,
  preserveSegmentStructure: false,
};

export type ProcessingOptionName = keyof ProcessingOptions;
export type NumericProcessingOptionName = Exclude<ProcessingOptionName, "preserveSegmentStructure">;

export interface ProcessingOptionIssue {
  readonly field: ProcessingOptionName;
  readonly message: string;
}

export type ProcessingOptionsValidation =
  | { readonly ok: true; readonly value: ProcessingOptions }
  | { readonly ok: false; readonly issues: readonly ProcessingOptionIssue[] };

export function validateProcessingOptions(options: ProcessingOptions): ProcessingOptionsValidation {
  const issues: ProcessingOptionIssue[] = [];
  const numericOptions: readonly [NumericProcessingOptionName, number][] = [
    ["simplifyDistanceMetres", options.simplifyDistanceMetres],
    ["minimumLoopLengthMetres", options.minimumLoopLengthMetres],
    ["maximumLoopLengthMetres", options.maximumLoopLengthMetres],
    ["loopClosureThresholdMetres", options.loopClosureThresholdMetres],
  ];
  for (const [field, value] of numericOptions) {
    if (!Number.isFinite(value)) {
      issues.push({ field, message: "Введите конечное число." });
    } else if (value < 0) {
      issues.push({ field, message: "Значение не может быть отрицательным." });
    }
  }

  if (
    Number.isFinite(options.maximumLoopLengthMetres) &&
    options.maximumLoopLengthMetres === 0
  ) {
    issues.push({ field: "maximumLoopLengthMetres", message: "Максимальная длина должна быть больше нуля." });
  }
  if (
    Number.isFinite(options.loopClosureThresholdMetres) &&
    options.loopClosureThresholdMetres === 0
  ) {
    issues.push({
      field: "loopClosureThresholdMetres",
      message: "Порог замыкания должен быть больше нуля.",
    });
  }
  if (options.minimumLoopLengthMetres > options.maximumLoopLengthMetres) {
    issues.push({
      field: "minimumLoopLengthMetres",
      message: "Минимальная длина не должна превышать максимальную.",
    });
  }

  return issues.length === 0 ? { ok: true, value: { ...options } } : { ok: false, issues };
}
