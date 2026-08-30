import { useMemo, useState } from "react";
import { buildMapViewModel } from "../app/mapViewModel";
import type { ProcessingResult } from "../app/sessionReducer";
import type { LoopId } from "../domain/model";
import { TrackMap, type MapLayerVisibility } from "./TrackMap";

interface ReviewWorkspaceProps {
  readonly result: ProcessingResult;
  readonly selectedLoopIds: ReadonlySet<LoopId>;
  readonly fileCount: number;
  readonly onLoopToggle: (id: LoopId) => void;
  readonly onOpenFiles: () => void;
  readonly onSave: () => void;
  readonly exporting: boolean;
  readonly lastExport: { readonly path: string; readonly name: string } | null;
  readonly error: string | null;
}

const INITIAL_VISIBILITY: MapLayerVisibility = { original: true, simplified: true, loops: true, result: false };

function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

export function ReviewWorkspace({ result, selectedLoopIds, fileCount, onLoopToggle, onOpenFiles, onSave, exporting, lastExport, error }: ReviewWorkspaceProps) {
  const [visibility, setVisibility] = useState(INITIAL_VISIBILITY);
  const [focusedLoop, setFocusedLoop] = useState<{ readonly loopId: LoopId; readonly request: number } | null>(null);
  const model = useMemo(() => buildMapViewModel(result, selectedLoopIds), [result, selectedLoopIds]);
  const pointCount = result.simplifiedTrack.segments.reduce((total, segment) => total + segment.points.length, 0);
  const selectedLength = model.loops.filter((loop) => loop.selected).reduce((total, loop) => total + loop.pathLengthMetres, 0);
  const toggleLayer = (layer: keyof MapLayerVisibility) => setVisibility((current) => ({ ...current, [layer]: !current[layer] }));
  const focusLoop = (id: LoopId) => setFocusedLoop((current) => ({ loopId: id, request: (current?.request ?? 0) + 1 }));

  return (
    <section className="review-workspace" aria-labelledby="review-heading">
      <header className="review-toolbar">
        <div><h1 id="review-heading">Review detected loops</h1><p>{fileCount} file(s) · {pointCount.toLocaleString()} simplified points</p></div>
        <div className="review-counts"><strong>{model.loops.length}</strong> detected <span>·</span> <strong>{selectedLoopIds.size}</strong> selected</div>
        <div className="review-actions">
          <button type="button" disabled={exporting} onClick={onOpenFiles}>Open new files</button>
          <button className="save-button" type="button" disabled={exporting} onClick={onSave}>{exporting ? "Saving…" : lastExport === null ? "Save result as…" : "Save another copy"}</button>
        </div>
      </header>
      {error === null ? null : <div className="review-notice review-notice--error" role="alert">{error}</div>}
      {lastExport === null ? null : <div className="review-notice review-notice--success" role="status"><strong>Saved {lastExport.name}</strong><span title={lastExport.path}>{lastExport.path}</span></div>}
      <div className="review-body">
        <TrackMap model={model} visibility={visibility} onLoopToggle={onLoopToggle} focusedLoop={focusedLoop} />
        <aside className="review-sidebar">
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
                  <li key={loop.loopId} className={loop.selected ? "is-selected" : undefined}>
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
