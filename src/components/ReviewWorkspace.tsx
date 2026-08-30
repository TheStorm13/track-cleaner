import { useMemo, useRef, useState } from "react";
import { buildMapViewModel } from "../app/mapViewModel";
import type { ProcessingResult } from "../app/sessionReducer";
import type { LoopId } from "../domain/model";
import type { ProcessingOptionIssue, ProcessingOptions } from "../domain/processingOptions";
import { TrackMap, type MapLayerVisibility } from "./TrackMap";

interface ReviewWorkspaceProps {
  readonly result: ProcessingResult;
  readonly selectedLoopIds: ReadonlySet<LoopId>;
  readonly fileCount: number;
  readonly options: ProcessingOptions;
  readonly optionIssues: readonly ProcessingOptionIssue[];
  readonly onLoopToggle: (id: LoopId) => void;
  readonly onOptionChange: (field: keyof ProcessingOptions, value: string) => void;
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

function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

export function ReviewWorkspace({ result, selectedLoopIds, fileCount, options, optionIssues, onLoopToggle, onOptionChange, onAnalyze, onCancelAnalyze, onOpenFiles, onSave, exporting, analyzing, progress, lastExport, error }: ReviewWorkspaceProps) {
  const [visibility, setVisibility] = useState(INITIAL_VISIBILITY);
  const [focusedLoop, setFocusedLoop] = useState<{ readonly loopId: LoopId; readonly request: number } | null>(null);
  const loopItemsRef = useRef(new Map<LoopId, HTMLLIElement>());
  const model = useMemo(() => buildMapViewModel(result, selectedLoopIds), [result, selectedLoopIds]);
  const pointCount = result.simplifiedTrack.segments.reduce((total, segment) => total + segment.points.length, 0);
  const selectedLength = model.loops.filter((loop) => loop.selected).reduce((total, loop) => total + loop.pathLengthMetres, 0);
  const toggleLayer = (layer: keyof MapLayerVisibility) => setVisibility((current) => ({ ...current, [layer]: !current[layer] }));
  const focusLoop = (id: LoopId) => {
    setFocusedLoop((current) => ({ loopId: id, request: (current?.request ?? 0) + 1 }));
    loopItemsRef.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <section className="review-workspace" aria-labelledby="review-heading">
      <header className="review-toolbar">
        <div><h1 id="review-heading">Review detected loops</h1><p>{fileCount} file(s) · {pointCount.toLocaleString()} simplified points</p></div>
        <div className="review-counts"><strong>{model.loops.length}</strong> detected <span>·</span> <strong>{selectedLoopIds.size}</strong> selected</div>
        <div className="review-actions">
          <button type="button" disabled={exporting || analyzing} onClick={onOpenFiles}>Open new files</button>
          <button className="save-button" type="button" disabled={exporting || analyzing} onClick={onSave}>{exporting ? "Saving…" : lastExport === null ? "Save result as…" : "Save another copy"}</button>
        </div>
      </header>
      {error === null ? null : <div className="review-notice review-notice--error" role="alert">{error}</div>}
      {lastExport === null ? null : <div className="review-notice review-notice--success" role="status"><strong>Saved {lastExport.name}</strong><span title={lastExport.path}>{lastExport.path}</span></div>}
      <div className="review-body">
        <TrackMap model={model} visibility={visibility} onLoopFocus={focusLoop} focusedLoop={focusedLoop} />
        <aside className="review-sidebar">
          <section className="loop-search-settings" aria-labelledby="loop-search-heading">
            <h2 id="loop-search-heading">Loop search</h2>
            <div className="loop-search-grid">
              {([
                ["minimumLoopLengthMetres", "Minimum length"],
                ["maximumLoopLengthMetres", "Maximum length"],
                ["loopClosureThresholdMetres", "Closure threshold"],
              ] as const).map(([field, label]) => {
                const issue = optionIssues.find((candidate) => candidate.field === field);
                return (
                  <label key={field}>
                    <span>{label} <small>m</small></span>
                    <input type="number" min="0" step="1" disabled={analyzing || exporting} value={Number.isNaN(options[field]) ? "" : options[field]} onChange={(event) => onOptionChange(field, event.currentTarget.value)} aria-invalid={issue !== undefined} />
                    {issue === undefined ? null : <em>{issue.message}</em>}
                  </label>
                );
              })}
            </div>
            <div className="loop-search-actions">
              <button type="button" disabled={analyzing || exporting} onClick={onAnalyze}>{analyzing ? "Searching…" : "Search again"}</button>
              {analyzing ? <button type="button" onClick={onCancelAnalyze}>Cancel</button> : null}
            </div>
            {analyzing && progress !== null ? <div className="loop-search-progress" role="status"><progress max={Math.max(progress.total, 1)} value={progress.completed} /><span>{progress.completed} / {progress.total}</span></div> : null}
          </section>
          <section className="layer-controls" aria-labelledby="layers-heading">
            <h2 id="layers-heading">Layers</h2>
            {([
              ["simplified", "Simplified track"], ["original", "Original track"], ["loops", "Detected loops"], ["result", "Result preview"],
            ] as const).map(([layer, label]) => (
              <label key={layer}><input type="checkbox" checked={visibility[layer]} onChange={() => toggleLayer(layer)} /><span className={`layer-swatch layer-swatch--${layer}`} />{label}</label>
            ))}
          </section>
          <section className="loop-browser" aria-labelledby="loops-heading">
            <div className="loop-browser-heading"><h2 id="loops-heading">Detected loops</h2><span>Length · Closure</span></div>
            {model.loops.length === 0 ? <p className="no-loops">No loops were detected with these settings.</p> : (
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
                      <input aria-label={`Select ${loop.label}`} type="checkbox" checked={loop.selected} onChange={() => onLoopToggle(loop.loopId)} />
                      <button className="loop-focus-button" type="button" onClick={() => focusLoop(loop.loopId)}>
                        <span className="loop-number">{loop.label.replace("Loop ", "")}</span>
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
            <strong>{selectedLoopIds.size} {selectedLoopIds.size === 1 ? "loop" : "loops"} selected</strong>
            <span>{formatDistance(selectedLength)} total length</span>
            <p>Selected loops will be removed from the result.</p>
          </footer>
        </aside>
      </div>
    </section>
  );
}
