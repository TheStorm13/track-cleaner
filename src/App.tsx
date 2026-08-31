import { useEffect, useMemo, useReducer, useRef, useState } from "react";

import { initialSessionState, sessionReducer } from "./app/sessionReducer";
import { openAndReadGpxFiles, processLoadedFiles, saveProcessingResult } from "./app/workflow";
import { ReviewWorkspace } from "./components/ReviewWorkspace";
import { validateProcessingOptions, type NumericProcessingOptionName } from "./domain/processingOptions";
import { nativeExportAccess, nativeFileAccess } from "./platform/files";
import { LoopDetectionCancelledError, LoopDetectorClient } from "./workers/loopDetectorClient";

function RouteMark() {
  return (
    <svg aria-hidden="true" className="route-mark" viewBox="0 0 48 24">
      <path d="M5 17c7-15 14 7 24-5 5-6 8-3 14-7" />
      <circle cx="5" cy="17" r="3" />
      <circle cx="43" cy="5" r="3" />
    </svg>
  );
}

type HelpPage = "preparation" | "review";

const HELP_CONTENT: Record<HelpPage, { readonly title: string; readonly sections: readonly { readonly heading: string; readonly text: string }[] }> = {
  preparation: {
    title: "Как подготовить GPX-треки",
    sections: [
      { heading: "Что здесь происходит", text: "Приложение читает выбранные GPX-файлы, проверяет их и готовит единый трек к поиску повторных петель. Исходные файлы остаются без изменений." },
      { heading: "Как пользоваться", text: "Откройте один или несколько файлов, убедитесь, что они отмечены как готовые, задайте шаг упрощения и запустите анализ. Файл с ошибкой можно удалить из списка или заменить." },
      { heading: "Что можно настроить", text: "Шаг упрощения уменьшает количество точек перед анализом. Флаг «Сохранить сегментную структуру» оставляет исходные разрывы между сегментами. Если он выключен, соседние по времени сегменты соединяются только при расстоянии не более 1 км и временном разрыве не более 24 часов. Сегменты без времени не соединяются." },
      { heading: "Как получить лучший результат", text: "Загружайте треки одной поездки вместе и начинайте с небольшого шага упрощения. Если анализ идёт слишком долго, увеличивайте значение постепенно." },
    ],
  },
  review: {
    title: "Как проверить найденные петли",
    sections: [
      { heading: "Что здесь происходит", text: "На карте показаны исходный, упрощённый и итоговый треки, а справа — найденные повторные петли. Отмеченные петли будут удалены при сохранении." },
      { heading: "Как пользоваться", text: "Нажмите на петлю в списке или на её номер на карте, чтобы приблизить участок. Отметьте только те петли, которые действительно нужно удалить, затем сохраните результат в новый GPX-файл." },
      { heading: "Что можно настроить", text: "Параметры длины и замыкания меняют поиск петель, а переключатели слоёв помогают сравнить исходный и итоговый маршрут. После изменения параметров нажмите «Найти заново»." },
      { heading: "Как получить лучший результат", text: "Проверяйте сомнительные участки при включённых слоях исходного и итогового трека. Сначала выбирайте очевидные повторы и не перезаписывайте исходные файлы." },
    ],
  },
};

function HelpDialog({ page, onClose }: { readonly page: HelpPage; readonly onClose: () => void }) {
  const content = HELP_CONTENT[page];
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div className="help-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header className="help-dialog-heading">
          <div>
            <p className="eyebrow">Подробная справка</p>
            <h2 id="help-title">{content.title}</h2>
          </div>
          <button ref={closeButtonRef} className="help-close-button" type="button" onClick={onClose} aria-label="Закрыть справку">×</button>
        </header>
        <div className="help-sections">
          {content.sections.map((section) => (
            <section key={section.heading}>
              <h3>{section.heading}</h3>
              <p>{section.text}</p>
            </section>
          ))}
        </div>
        <footer className="help-dialog-footer">
          <button className="primary-button" type="button" onClick={onClose}>Понятно</button>
        </footer>
      </section>
    </div>
  );
}

export function App() {
  const [session, dispatch] = useReducer(sessionReducer, initialSessionState);
  const [helpOpen, setHelpOpen] = useState(false);
  const detector = useMemo(() => new LoopDetectorClient(), []);

  useEffect(() => () => detector.dispose(), [detector]);

  const readyFiles = session.files.filter((file) => file.status === "ready");
  const isBusy = session.phase === "loading" || session.phase === "processing" || session.phase === "exporting";
  const reviewPage = (["processing", "review", "exporting", "completed"] as const).includes(session.phase as "processing" | "review" | "exporting" | "completed") && session.result !== null;

  async function handleOpen(): Promise<void> {
    dispatch({ type: "loading-started" });
    try {
      const loaded = await openAndReadGpxFiles(nativeFileAccess);
      if (loaded !== null) {
        dispatch({ type: "loading-finished", files: loaded });
      } else {
        dispatch({ type: "loading-finished", files: session.files });
      }
    } catch (error) {
      dispatch({
        type: "loading-failed",
        error: { code: "FILE_READ_ERROR", message: "Не удалось открыть окно выбора файлов. Попробуйте ещё раз.", technicalDetail: error instanceof Error ? error.message : String(error) },
      });
    }
  }

  function handleOptionChange(field: NumericProcessingOptionName, value: string): void {
    dispatch({ type: "option-changed", field, value: value === "" ? Number.NaN : Number(value) });
  }

  async function handleAnalyze(): Promise<void> {
    const validation = validateProcessingOptions(session.options);
    if (!validation.ok) {
      dispatch({ type: "validation-failed", issues: validation.issues });
      return;
    }
    dispatch({ type: "processing-started", options: validation.value });
    try {
      const result = await processLoadedFiles(readyFiles, validation.value, detector, (progress) =>
        dispatch({ type: "processing-progress", ...progress }),
      );
      dispatch({ type: "processing-finished", result });
    } catch (error) {
      if (error instanceof LoopDetectionCancelledError) {
        dispatch({ type: "processing-cancelled" });
      } else {
        dispatch({
          type: "processing-failed",
          error: { code: "PROCESSING_ERROR", message: "Не удалось выполнить анализ. Исходные файлы не изменены.", technicalDetail: error instanceof Error ? error.message : String(error) },
        });
      }
    }
  }

  async function handleSave(): Promise<void> {
    if (session.result === null) return;
    dispatch({ type: "export-started" });
    const outcome = await saveProcessingResult(readyFiles, session.result, session.selectedLoopIds, nativeExportAccess);
    if (outcome.status === "cancelled") dispatch({ type: "export-cancelled" });
    else if (outcome.status === "saved") dispatch({ type: "export-completed", path: outcome.path, name: outcome.name });
    else dispatch({ type: "export-failed", error: outcome.error });
  }

  return (
    <main className="app-shell">
      <header className="titlebar">
        <RouteMark />
        <span className="product-name">Очистка GPX</span>
        <button className="help-button" type="button" onClick={() => setHelpOpen(true)} aria-haspopup="dialog">
          <span aria-hidden="true">?</span>
          Как пользоваться
        </button>
      </header>

      {reviewPage ? (
        <ReviewWorkspace
          result={session.result}
          selectedLoopIds={session.selectedLoopIds}
          fileCount={readyFiles.length}
          options={session.options}
          optionIssues={session.optionIssues}
          onLoopToggle={(id) => dispatch({ type: "loop-toggled", id })}
          onOptionChange={handleOptionChange}
          onAnalyze={handleAnalyze}
          onCancelAnalyze={() => detector.cancelActive()}
          onOpenFiles={handleOpen}
          onSave={handleSave}
          exporting={session.phase === "exporting"}
          analyzing={session.phase === "processing"}
          progress={session.progress}
          lastExport={session.lastExport}
          error={session.error?.message ?? null}
        />
      ) : <section className="workspace" aria-labelledby="workspace-heading">
        <div className="workspace-heading">
          <div>
            <p className="eyebrow">Настольное приложение</p>
            <h1 id="workspace-heading">Подготовка GPX-треков</h1>
            <p>Откройте один или несколько файлов, проверьте их и запустите обработку.</p>
          </div>
          <button className="primary-button" type="button" disabled={isBusy} onClick={handleOpen}>
            {session.phase === "loading" ? "Открытие…" : session.files.length > 0 ? "Открыть другие файлы" : "Открыть GPX-файлы"}
          </button>
        </div>

        {session.error !== null ? <div className="error-banner" role="alert">{session.error.message}</div> : null}

        {session.files.length === 0 ? (
          <div className="empty-panel">
            <RouteMark />
            <h2>Треки не загружены</h2>
            <p>Исходные файлы читаются напрямую и никогда не изменяются.</p>
          </div>
        ) : (
          <div className="workspace-grid">
            <section className="panel" aria-labelledby="files-heading">
              <div className="panel-heading">
                <h2 id="files-heading">Выбранные файлы</h2>
                <span>готово: {readyFiles.length} · с ошибками: {session.files.length - readyFiles.length}</span>
              </div>
              <ul className="file-list">
                {session.files.map((file) => (
                  <li key={file.id} className={`file-row file-row--${file.status}`}>
                    <div>
                      <strong>{file.name}</strong>
                      <span>{file.status === "ready" ? `треков: ${file.document.tracks.length}` : file.message}</span>
                    </div>
                    <button type="button" disabled={isBusy} onClick={() => dispatch({ type: "file-removed", id: file.id })} aria-label={`Удалить ${file.name}`}>Удалить</button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="panel" aria-labelledby="options-heading">
              <div className="panel-heading"><h2 id="options-heading">Обработка</h2></div>
              <div className="option-grid">
                {([
                  ["simplifyDistanceMetres", "Шаг упрощения"],
                ] as const).map(([field, label]) => {
                  const issue = session.optionIssues.find((candidate) => candidate.field === field);
                  return (
                    <label key={field}>
                      <span>{label} <small>метры</small></span>
                      <input type="number" min="0" step="1" disabled={isBusy} value={Number.isNaN(session.options[field]) ? "" : session.options[field]} onChange={(event) => handleOptionChange(field, event.currentTarget.value)} aria-invalid={issue !== undefined} />
                      {issue === undefined ? null : <em>{issue.message}</em>}
                    </label>
                  );
                })}
                <label className="segment-structure-option">
                  <input
                    type="checkbox"
                    disabled={isBusy}
                    checked={session.options.preserveSegmentStructure}
                    onChange={(event) => dispatch({ type: "segment-structure-changed", value: event.currentTarget.checked })}
                  />
                  <span>Сохранить сегментную структуру <small>Не соединять разрывы между исходными сегментами</small></span>
                </label>
              </div>
              <div className="processing-actions">
                <button className="primary-button" type="button" disabled={isBusy || readyFiles.length === 0} onClick={handleAnalyze}>
                  {session.phase === "processing" ? "Анализ…" : "Анализировать треки"}
                </button>
                {session.phase === "processing" ? <button type="button" onClick={() => detector.cancelActive()}>Отменить</button> : null}
              </div>
              {session.progress !== null && session.phase === "processing" ? (
                <div className="progress-status" role="status">
                  <progress max={Math.max(session.progress.total, 1)} value={session.progress.completed} />
                  <span>{session.progress.completed} / {session.progress.total} шагов поиска</span>
                </div>
              ) : null}
            </section>
          </div>
        )}

      </section>}
      {helpOpen ? <HelpDialog page={reviewPage ? "review" : "preparation"} onClose={() => setHelpOpen(false)} /> : null}
    </main>
  );
}
