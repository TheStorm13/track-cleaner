import { useEffect, useMemo, useRef, useState } from "react";
import { buildMapGeometry, buildMapViewModel } from "../app/mapViewModel";
import type { ProcessingResult } from "../app/sessionReducer";
import type { LoopId } from "../domain/model";
import type { NumericProcessingOptionName, ProcessingOptionIssue, ProcessingOptions } from "../domain/processingOptions";
import { TrackMap, type MapLayerVisibility } from "./TrackMap";

interface ReviewWorkspaceProps {
  readonly result: ProcessingResult;
  readonly selectedLoopIds: ReadonlySet<LoopId>;
  readonly fileCount: number;
  readonly options: ProcessingOptions;
  readonly optionIssues: readonly ProcessingOptionIssue[];
  readonly onLoopToggle: (id: LoopId) => void;
  readonly onOptionChange: (field: NumericProcessingOptionName, value: string) => void;
  readonly onAnalyze: () => void;
  readonly onCancelAnalyze: () => void;
  readonly onOpenFiles: () => void;
  readonly onSave: () => void;
  readonly exporting: boolean;
  readonly analyzing: boolean;
  readonly progress: { readonly completed: number; readonly total: number } | null;
  readonly lastExport: { readonly path: string; readonly name: string } | null;
  readonly error: string | null;
}

const INITIAL_VISIBILITY: MapLayerVisibility = { original: true, simplified: true, loops: true, result: false };
const EXPORT_NOTICE_TIMEOUT_MS = 5_000;

function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} км` : `${Math.round(metres)} м`;
}

export function ReviewWorkspace({ result, selectedLoopIds, fileCount, options, optionIssues, onLoopToggle, onOptionChange, onAnalyze, onCancelAnalyze, onOpenFiles, onSave, exporting, analyzing, progress, lastExport, error }: ReviewWorkspaceProps) {
  const [visibility, setVisibility] = useState(INITIAL_VISIBILITY);
  const [focusedLoop, setFocusedLoop] = useState<{ readonly loopId: LoopId; readonly request: number } | null>(null);
  const [showExportNotice, setShowExportNotice] = useState(false);
  const loopItemsRef = useRef(new Map<LoopId, HTMLLIElement>());
  const mapGeometry = useMemo(() => buildMapGeometry(result), [result]);
  const model = useMemo(
    () => buildMapViewModel(result, selectedLoopIds, { geometry: mapGeometry, includeResult: visibility.result }),
    [mapGeometry, result, selectedLoopIds, visibility.result],
  );
  const pointCount = result.simplifiedTrack.segments.reduce((total, segment) => total + segment.points.length, 0);
  const selectedLength = model.loops.filter((loop) => loop.selected).reduce((total, loop) => total + loop.pathLengthMetres, 0);
  const toggleLayer = (layer: keyof MapLayerVisibility) => setVisibility((current) => ({ ...current, [layer]: !current[layer] }));
  const focusLoop = (id: LoopId) => {
    setFocusedLoop((current) => ({ loopId: id, request: (current?.request ?? 0) + 1 }));
    loopItemsRef.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  useEffect(() => {
    if (lastExport === null) {
      setShowExportNotice(false);
      return;
    }
    setShowExportNotice(true);
    const timeoutId = window.setTimeout(() => setShowExportNotice(false), EXPORT_NOTICE_TIMEOUT_MS);
    return () => window.clearTimeout(timeoutId);
  }, [lastExport]);

  return (
    <section className="review-workspace" aria-labelledby="review-heading">
      <header className="review-toolbar">
        <div><h1 id="review-heading">Проверка найденных петель</h1><p>файлов: {fileCount} · точек после упрощения: {pointCount.toLocaleString("ru-RU")}</p></div>
        <div className="review-counts">найдено: <strong>{model.loops.length}</strong> <span>·</span> выбрано: <strong>{selectedLoopIds.size}</strong></div>
        <div className="review-actions">
          <button type="button" disabled={exporting || analyzing} onClick={onOpenFiles}>Открыть другие файлы</button>
          <button className="save-button" type="button" disabled={exporting || analyzing} onClick={onSave}>{exporting ? "Сохранение…" : lastExport === null ? "Сохранить результат как…" : "Сохранить ещё одну копию"}</button>
        </div>
      </header>
      {error === null ? null : <div className="review-notice review-notice--error" role="alert">{error}</div>}
      {lastExport === null || !showExportNotice ? null : <div className="review-notice review-notice--success" role="status"><strong>Сохранено: {lastExport.name}</strong><span title={lastExport.path}>{lastExport.path}</span></div>}
      <div className="review-body">
        <TrackMap model={model} visibility={visibility} onLoopToggle={onLoopToggle} focusedLoop={focusedLoop} />
        <aside className="review-sidebar">
          <section className="loop-search-settings" aria-labelledby="loop-search-heading">
            <h2 id="loop-search-heading">Поиск петель</h2>
            <div className="loop-search-grid">
              {([
                ["minimumLoopLengthMetres", "Мин. длина"],
                ["maximumLoopLengthMetres", "Макс. длина"],
                ["loopClosureThresholdMetres", "Замыкание"],
              ] as const).map(([field, label]) => {
                const issue = optionIssues.find((candidate) => candidate.field === field);
                return (
                  <label key={field}>
                    <span>{label} <small>м</small></span>
                    <input type="number" min="0" step="1" disabled={analyzing || exporting} value={Number.isNaN(options[field]) ? "" : options[field]} onChange={(event) => onOptionChange(field, event.currentTarget.value)} aria-invalid={issue !== undefined} />
                    {issue === undefined ? null : <em>{issue.message}</em>}
                  </label>
                );
              })}
            </div>
            <div className="loop-search-actions">
              <button type="button" disabled={analyzing || exporting} onClick={onAnalyze}>{analyzing ? "Поиск…" : "Найти заново"}</button>
              {analyzing ? <button type="button" onClick={onCancelAnalyze}>Отменить</button> : null}
            </div>
            {analyzing && progress !== null ? <div className="loop-search-progress" role="status"><progress max={Math.max(progress.total, 1)} value={progress.completed} /><span>{progress.completed} / {progress.total}</span></div> : null}
          </section>
          <section className="layer-controls" aria-labelledby="layers-heading">
            <h2 id="layers-heading">Слои</h2>
            {([
              ["original", "Исходный трек"], ["simplified", "Упрощённый трек"], ["loops", "Найденные петли"], ["result", "Итоговый трек"],
            ] as const).map(([layer, label]) => (
              <label key={layer}><input type="checkbox" checked={visibility[layer]} onChange={() => toggleLayer(layer)} /><span className={`layer-swatch layer-swatch--${layer}`} />{label}</label>
            ))}
          </section>
          <section className="loop-browser" aria-labelledby="loops-heading">
            <div className="loop-browser-heading"><h2 id="loops-heading">Найденные петли</h2><span>Длина · Замыкание</span></div>
            {model.loops.length === 0 ? <p className="no-loops">С текущими настройками петли не найдены.</p> : (
              <ol className="loop-list">
                {model.loops.map((loop) => (
                  <li
                    key={loop.loopId}
                    className={`${loop.selected ? "is-selected " : ""}${focusedLoop?.loopId === loop.loopId ? "is-focused" : ""}`.trim() || undefined}
                    ref={(node) => {
                      if (node === null) loopItemsRef.current.delete(loop.loopId);
                      else loopItemsRef.current.set(loop.loopId, node);
                    }}
                  >
                    <div className="loop-row">
                      <input aria-label={`Выбрать ${loop.label}`} type="checkbox" checked={loop.selected} onChange={() => onLoopToggle(loop.loopId)} />
                      <button className="loop-focus-button" type="button" onClick={() => focusLoop(loop.loopId)}>
                        <span className="loop-number">{loop.label.replace("Петля ", "")}</span>
                        <span className="loop-name">{loop.label}</span>
                        <span className="loop-metric">{formatDistance(loop.pathLengthMetres)}<small>{formatDistance(loop.closureDistanceMetres)}</small></span>
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <footer className="selection-summary">
            <strong>Выбрано петель: {selectedLoopIds.size}</strong>
            <span>Общая длина: {formatDistance(selectedLength)}</span>
            <p>Выбранные петли будут удалены из итогового трека.</p>
          </footer>
        </aside>
      </div>
    </section>
  );
}
