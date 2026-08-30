# План миграции на desktop-приложение

Статус: ordered implementation plan, обновлён 30 августа 2026 года. Стадии 1–8 завершены; следующая стадия — 9.

Цель — перейти от Python CLI/Folium к Tauri 2 + React + TypeScript без sidecar, сохраняя Python-приложение как read-only reference до финальной приёмки. Существующей Python regression suite нет; риск компенсируется ранним GPX fixture corpus, маленькими стадиями, golden/differential checks и ручной проверкой, но не дополнительными архитектурными слоями.

## Правила выполнения миграции

- Каждая стадия — отдельная задача/PR и оставляет репозиторий запускаемым или как минимум проверяемым documented command.
- Старый Python-код не рефакторится «для удобства миграции» и не удаляется до стадии 10.
- Подтверждённые legacy defects не превращаются в compatibility requirements. Отклонения фиксируются в ADR/acceptance notes.
- Любая зависимость фиксируется только после narrow spike/test; особенно XML parser.
- Сначала корректность source GPX и pure algorithms, затем UI и packaging.

## Стадия 1. Зафиксировать compatibility corpus и product semantics

**Статус:** DONE (30 августа 2026 года).

**Цель:** превратить audit/invariants в проверяемый входной набор и закрыть четыре реальные product decisions.

**Входы:** `docs/current-application.md`, `docs/migration-invariants.md`, доступные пользовательские GPX или специально созданные минимальные fixtures, текущий Python reference.

**Выходы:** curated fixtures GPX 1.0/1.1, Garmin/unknown extensions, metadata/routes/waypoints, multiple tracks/segments, duplicate coordinates, missing/negative elevation/time, timezone variants, malformed XML, encoding cases; expected semantic manifests; записанные решения preservation/loop/cut/scale.

**Заменяет:** ничего; создаёт acceptance basis, которого сейчас нет.

**Ручная проверка:** открыть fixtures в независимом GPX viewer/validator; прогнать существующий Python там, где он способен дать output; сверить manifest с audit. Зафиксировать, что broken detector не является эталоном «0 loops».

**Реализовано:** curated corpus и semantic manifest находятся в `tests/fixtures/gpx/`, проверяющий скрипт — `tests/fixtures/verify_corpus.py`, четыре принятых продуктовых решения — в `docs/product-decisions.md`. Corpus покрывает GPX 1.0/1.1, metadata/routes/waypoints, multiple tracks/segments, Garmin и unknown extensions, дубликаты, отсутствующие/отрицательные значения, варианты времени, encoding declaration, пустой и malformed XML, а также loop/segment-boundary contract.

**Отклонения и ограничения:** пользовательские и release-generated GPX отсутствуют, поэтому corpus создан вручную. Реальная Latin-1 payload пока представлена ASCII-safe numeric character reference с ISO-8859-1 declaration. Независимый GUI viewer и Python `gpxpy` parity не запускались в этой среде; это не меняет Stage 3 round-trip и Stage 4 parity gates.

**Проверка:** `python tests/fixtures/verify_corpus.py`; `xmllint --noout` для всех valid fixtures и подтверждение ошибки для `malformed.gpx`; JSON manifest parse. Broken detector явно отмечен как неэталонное поведение.

## Стадия 2. Создать минимальный Tauri/React/TypeScript shell и build checks

**Статус:** DONE (30 августа 2026 года).

**Цель:** получить пустое устанавливаемое окно и reproducible dev/test/build pipeline без application functionality.

**Входы:** выбранный stack и repository structure из архитектуры.

**Выходы:** минимальный Vite/React entrypoint, Tauri 2 bootstrap, unit-test/typecheck/lint commands, Windows build configuration skeleton. Никаких GPX компонентов/algorithms.

**Заменяет:** будущую оболочку запуска, но Python CLI остаётся основным рабочим приложением.

**Ручная проверка:** dev window launches without terminal-facing workflow; production build opens as desktop window; no localhost/backend/sidecar process in production.

**Реализовано:** минимальный strict TypeScript React 19/Vite 8 entrypoint и desktop empty state находятся в `src/`; воспроизводимые npm scripts и lockfile — в `package.json`/`package-lock.json`; generated-minimal Tauri 2 bootstrap, capability, window и NSIS per-user skeleton — в `src-tauri/`. Добавлены desktop icon assets, unit smoke test, ESLint и TypeScript build checks. Команды запуска и проверки документированы в `README.md`.

**Архитектура:** application functionality, GPX modules, Tauri plugins и custom Rust commands не добавлялись. Production frontend встраивается из `dist`; localhost используется только Vite dev server. Rust ограничен generated bootstrap.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml` и `npm run tauri build -- --no-bundle` прошли. Built binary кратко запускался без stderr. Browser plugin отсутствовал, поэтому Playwright fallback проверил `http://127.0.0.1:1420` в 1120×720 и 390×844; page identity/content, отсутствие error overlay, console errors и layout clipping подтверждены. NSIS bundle на Windows и clean-machine install остаются acceptance checks стадии 10.

**Отклонения и ограничения:** TypeScript зафиксирован на 6.0.3, а не 7.0.2, потому что текущий `typescript-eslint` 8.68.0 поддерживает TypeScript только `<6.1`; peer checks не обходились. Stage 2 shell намеренно не содержит интерактивных controls, GPX workflow или native dialog/fs plugins.

## Стадия 3. Доказать GPX parse/serialize и source-preservation strategy

**Статус:** DONE (30 августа 2026 года).

**Цель:** выбрать и зафиксировать XML implementation до переноса алгоритмов.

**Входы:** corpus стадии 1, provisional `fast-xml-parser`, contract из `future-architecture.md`.

**Выходы:** `gpx/xml`, typed projection, validator, serializer transformation plan; golden semantic round-trip tests; documented namespace/version/encoding/timestamp policy. Если candidate не проходит — documented switch to DOM strategy, без изменения domain API.

**Заменяет:** `gpxpy.parse` и `GPX.to_xml` только на test/library уровне; ещё не подключено к GUI workflow.

**Ручная проверка:** parse → no-op serialize → reparse preserves required elements/values/extensions; independent GPX tools open outputs; malformed files yield actionable diagnostics; no external entities/network.

**Реализовано:** `fast-xml-parser` 5.11.1 зафиксирован после corpus spike. Ordered XML adapter находится в `src/gpx/xml.ts`, decoding policy — в `src/gpx/encoding.ts`, typed projection/source identities — в `src/gpx/model.ts` и `src/gpx/parse.ts`, validation — в `src/gpx/validate.ts`, UTF-8 serializer и source-node transformation plan — в `src/gpx/serialize.ts`. Контракт namespace/version/encoding/timestamp/preservation описан в `docs/gpx-preservation-policy.md`.

**Архитектура:** XML tree остаётся canonical document, typed projection является derived model. Unknown nodes/attributes, namespace-prefixed names и extensions не преобразуются в coordinate-only DTO. Serializer клонирует source tree и применяет адресные изменения по stable per-document source-node id. React, Tauri и domain algorithms не входят в GPX modules.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (16 tests) и `npm run build` прошли. Все valid fixtures выполняют parse → serialize UTF-8 → reparse с равной typed projection и counts; Garmin/unknown namespaces/extensions сохраняются. Проверены lexical coordinate/elevation/time values, timezone-less policy, ISO-8859-1 declaration, actionable malformed XML location, invalid version/coordinates/elevation/timestamp, DOCTYPE rejection и точечное удаление source node без потери unrelated extensions. Stage 1 `xmllint` validation остаётся independent XML consumer check.

**Отклонения и ограничения:** byte-for-byte XML identity не обещается согласно ADR-002/PD-001. Custom/external entities и `DOCTYPE` намеренно запрещены. Namespace prefix collision/rebinding при merge нескольких roots требует конкретного merge transformation стадии 4; no-op и single-source transformation сохраняют исходные declarations/prefixed names. Независимый GUI GPX viewer не запускался в этой Linux environment.

## Стадия 4. Перенести pure GPX model и deterministic algorithms

**Статус:** DONE (30 августа 2026 года).

**Цель:** реализовать framework-independent TypeScript core с parity для подтверждённых полезных правил.

**Входы:** audit algorithms, migration invariants, fixtures/manifests, XML projection API.

**Выходы:** stable identities, options validation, track-date sorting, merge, fixed-radius Haversine, simplification, loop detector as pure function, range-based cut/export preparation; unit/golden tests around strict thresholds and order.

**Заменяет:** `TrackPreprocessor`, `TrackMerger`, `TrackAnalyzer/GpxUtils`, `TrackSimplifier`, semantic body of `TrackCutter`.

**Ручная проверка:** compare point/segment order and values with Python outputs where legacy is correct; hand-check threshold edge fixtures; verify intentional fixes for worker dispatch, off-by-one and duplicate deletion against approved product semantics.

**Реализовано:** framework-independent model и stable source identities находятся в `src/domain/model.ts` и `src/gpx/toDomain.ts`; options validation, fixed-radius Haversine, deterministic sort, merge, greedy simplification, pure loop detector, range-based cut и export preparation — в соответствующих малых модулях `src/domain/`. Точная parity/fix policy записана в `docs/domain-algorithm-parity.md`.

**Архитектура:** domain не зависит от React, Tauri, Leaflet, XML library или Web Worker API. Canonical GPX остаётся source-preserving XML Stage 3; domain points несут source references, а export preparation возвращает identities, не реконструированный coordinate-only GPX. Detector пока вызывается только напрямую тестами и не подключён к UI thread.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (26 tests), `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml` и Stage 1 corpus verifier прошли. Проверены defaults/invalid options, численное Haversine, newest-first/stable ordering, segment order, legacy key-point simplification, empty/single-point segments, inclusive loop ranges, strict min/closure and inclusive max thresholds, per-segment detection, duplicate-safe cutting и export source identities.

**Parity и intentional fixes:** segment/point order, Haversine radius, greedy last-retained rule, `(elevation ?? 0)` key point и loop inequalities сверены с Python source. Runtime differential Python output не выполнен, потому что `gpxpy`/`haversine` не установлены; fixture expectations и hand-computed thresholds использованы вместо неподтверждённой package-version numerics. Broken worker dispatch, mode-2 off-by-one, nondeterministic completion order и global coordinate/elevation deletion намеренно не перенесены согласно PD-002.

**Ограничения:** multi-root XML assembly и deterministic namespace-prefix collision handling не являются pure algorithm responsibility и остаются для export adapter после application integration. O(n³)-style detector намеренно не оптимизирован; Stage 5 обязан изолировать его одним persistent worker до UI use.

## Стадия 5. Добавить Web Worker protocol, progress и cancellation

**Статус:** DONE (30 августа 2026 года).

**Цель:** выполнять исправленный loop detector без блокировки UI и без изменения pure detector contract.

**Входы:** detector стадии 4, representative large fixtures.

**Выходы:** single persistent module worker, typed request/result/error/progress messages, stale-job protection, cooperative cancellation and terminate fallback, worker integration tests.

**Заменяет:** `ProcessPoolExecutor`, `as_completed` и `tqdm` current implementation.

**Ручная проверка:** UI/main-thread test harness remains responsive; progress monotonic; cancel stops visible job promptly; restart after cancellation succeeds; same input/options produce deterministic ordered ranges.

**Реализовано:** typed structured-clone protocol, compact payload projection, cooperative runner, module worker entrypoint и persistent application-thread client находятся в `src/workers/`. Stage 4 detector refactored only to expose pure single-start-index scanning; synchronous results remain unchanged. Protocol/lifecycle contract documented in `docs/worker-protocol.md`.

**Архитектура:** один lazy persistent worker, один visible active job, plain arrays of `{id, latitude, longitude}`, job ids, stale-message rejection, batched real progress, cooperative cancel и 250 ms terminate fallback. XML/DOM, React, Tauri and Leaflet do not cross or own the worker boundary. Worker pool/custom Rust/algorithm optimization were not introduced.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (32 tests), `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml` и Stage 1 corpus verifier прошли. Runner output is compared directly with pure detector output; progress starts at zero, remains monotonic and reaches total. Tests cover cancellation after yielding, persistent restart, stale/non-monotonic messages, forced termination/recreation and immediate replacement of an active job.

**Отклонения и ограничения:** no React UI harness exists before Stage 6, поэтому responsiveness проверена на runner yield/cancel boundary и client Worker-event integration, не через visible progress control. Progress throttling is iteration-batched rather than time-estimated. Initial payload uses plain arrays; typed arrays/pool/Rust remain deferred to profiling. Worker is implemented and build/type tested but is not instantiated by the Stage 2 empty shell.

## Стадия 6. Реализовать native open/read and session workflow

**Статус:** DONE (30 августа 2026 года).

**Цель:** заменить fixed `gpx_files/raw` на пользовательский native multi-file workflow.

**Входы:** Tauri dialog/fs plugins, parser/core APIs, least-privilege capability design.

**Выходы:** `platform/files`, open dialog, selected file list/status, independent per-file errors, validated processing controls, application reducer/workflow through ready/processing/review states.

**Заменяет:** `GPXStorage.find_gpx_files/load_gpx`, CLI intro/path prompts и parameter input.

**Ручная проверка:** select one/many files; cancel safely; one malformed file does not block valid ones; paths outside selection are inaccessible; sort/merge/simplify/analyze reaches review; inputs remain unchanged.

**Реализовано:** official Tauri dialog/fs plugins и их narrow wrappers находятся в `src/platform/files.ts`; multi-select GPX dialog, byte reads, per-file read/parse results и display-name-only UI заменяют fixed directory scan. In-memory phase reducer находится в `src/app/sessionReducer.ts`, orchestration open → parse → sort → merge → simplify → worker analyze — в `src/app/workflow.ts`. `src/App.tsx` теперь показывает initial/loading/ready/processing/review states, независимые статусы файлов, validated numeric controls, real worker progress/cancel и Stage 6 review summary. Source-preserving `GpxDocument` остаётся в каждой successful session entry для последующего export.

**Архитектура:** React отвечает только за controls/state rendering и вызывает application workflow; parsing/algorithms остаются в framework-independent modules, а expensive detection идёт через один Stage 5 worker. Native integration использует только official plugins registered в generated-minimal Rust bootstrap. Capability разрешает `dialog:allow-open` и `fs:allow-read-file`; выбранные файлы добавляются dialog plugin в runtime fs scope по одному. Broad directory/write/shell/network permissions, custom Rust commands и persistent store не добавлены. Абсолютные paths живут только в текущем reducer state и не отображаются пользователю.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (37 tests), `npm run build` и `cargo check --manifest-path src-tauri/Cargo.toml` прошли. Workflow tests подтверждают cancellation without reads, valid + malformed + unreadable independent outcomes и ready pipeline through worker boundary; reducer tests покрывают per-file failure и option validation. Production build emits separate worker module chunk. Tauri dialog 2.7.2 source inspected после dependency resolution: selected file paths динамически добавляются только в fs scope; configured capability contains no static filesystem scope. Stage 1 corpus verifier remains green.

**Отклонения и ограничения:** Browser plugin отсутствует, а Playwright fallback не смог запуститься из-за отсутствующего Chromium executable; Vite dev server launch confirmed, но screenshot/interactive browser QA не заявляется. Реальный native dialog click and OS permission denial требуют desktop-window/target-platform manual acceptance; browser cannot exercise Tauri IPC. Stage 6 intentionally stops at numeric review summary: Leaflet map, loop selection and export belong to stages 7–8. Reopening replaces the in-memory selection; session is not persisted per ADR-008.

## Стадия 7. Реализовать Leaflet review workspace and selection

**Статус:** DONE (30 августа 2026 года).

**Цель:** дать пользователю единый визуальный review вместо шести Folium HTML files.

**Входы:** processing result, map view model contract, approved selection/cut semantics.

**Выходы:** TrackMap with main/before-after layers, detected overlays, selected styling, click/list toggle, fit bounds, zoom/pan, layer visibility; selection keyed by stable loop id; result preview.

**Заменяет:** `TrackVisualizer` Folium output и CLI segment-number editor.

**Ручная проверка:** current visualization capabilities are mapped to live UI; segment/list selection stays synchronized; repeated coordinates do not select/remove unrelated ranges; map does not mutate GPX; rerun options clears/reconciles stale results correctly.

**Реализовано:** render-only `MapViewModel` и projection original/simplified/result tracks, inclusive loop overlays и bounds находятся в `src/app/mapViewModel.ts`. `src/components/TrackMap.tsx` реализует React-Leaflet map с OSM tiles/attribution, zoom/pan, metric scale, fit bounds, before/after layers, clickable loop overlays и selected styling. `src/components/ReviewWorkspace.tsx` объединяет карту, visibility controls, synchronized loop list и result-preview summary в одном desktop workspace. Selection хранится reducer по stable `loopId`; result preview derives through Stage 4 `cutSelectedLoops`, поэтому repeated coordinates вне выбранного source range не затрагиваются. Rerun/open/remove очищают stale selection.

**Архитектура:** выбранный ADR-003 stack реализован через Leaflet + React-Leaflet. Map receives coordinates/labels/ids only and cannot access canonical `GpxDocument`, source XML, Tauri or processing algorithms. Layer visibility and fit requests remain local presentation state; selection remains application state. No map objects become canonical data, and no preview decimation/algorithm change was introduced. CSP allows only the chosen HTTPS OSM tile host in addition to existing local image sources; attribution remains visible. Offline tiles remain deferred.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (40 tests), `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, Stage 1 corpus verifier и `git diff --check` прошли. Map view-model tests verify ordered original coordinates, inclusive overlay positions, bounds, absence of XML, stable-id selected styling and result preview retaining only non-selected range point identities. Reducer test verifies toggle by stable loop id. Production build includes Leaflet/React-Leaflet and the separate detector worker chunk.

**Отклонения и ограничения:** browser plugin отсутствует. Playwright Chromium initially отсутствовал; разрешённая temporary runtime download stalled без output и была остановлена, поэтому rendered screenshot/concept comparison и real polyline click QA не заявляются. Generated desktop concept зафиксировал intended compact map/sidebar hierarchy, но не является committed runtime asset. Native/manual acceptance всё ещё должна проверить online tiles, zoom/pan/fit, layer toggles и map/list synchronization на target WebView. OSM tiles требуют network и подпадают под provider usage/privacy policy; offline map/caching не входят в v1. Export remains Stage 8.

## Стадия 8. Реализовать Save As/export and unified errors

**Статус:** DONE (30 августа 2026 года).

**Цель:** завершить end-to-end user journey с честным native export.

**Входы:** serializer, current selection/result, Tauri save/fs plugin, error contract.

**Выходы:** filename suggestion, native save dialog, overwrite/cancel behavior, UTF-8 serialization/write, success only after confirmed write, user-safe errors + diagnostics.

**Заменяет:** fixed `merged_tracks.gpx`, `simplified_track.gpx`, `result_track.gpx` writes и false-success behavior. В v1 экспортируется итог; intermediate debug exports не обязательны.

**Ручная проверка:** save/reopen in this app and independent GPX viewer; cancel/no overwrite behavior; read-only/unavailable target yields `EXPORT_ERROR`; compare semantic manifest with expected result; source files unchanged.

**Реализовано:** native save/write boundary и filename suggestion находятся в `src/platform/files.ts` и `src/app/workflow.ts`; reducer теперь поддерживает exporting/completed, neutral cancel, retryable `EXPORT_ERROR`, internal technical detail и confirmed last export. Review toolbar показывает `Save result as…`, real saving disabled state, success only after resolved write и `Save another copy`. Suggested filename — `<stem>-cleaned.gpx` для одного input и `merged-tracks-cleaned.gpx` для нескольких. Exact/case-insensitive Windows-style input-path match блокируется до write, поэтому source GPX не перезаписывается.

**GPX export:** `src/gpx/exportMerged.ts` создаёт UTF-8 output с одним `Merged Track`, применяет simplify/cut по stable source node ids и копирует retained source point/segment subtrees вместо coordinate reconstruction. Primary sorted document supplies version/root/full metadata/creator with intentional merged name/description; secondary waypoints/routes, unknown root nodes, root extensions, track extensions и unknown track nodes сохраняются. Required root namespace bindings are combined; prefix collisions receive deterministic suffixes and imported qualified element/attribute names are renamed. Concrete metadata/version/prefix policy записана в `docs/gpx-preservation-policy.md`.

**Архитектура:** official dialog `save` + fs `writeFile` are the only native operations. Rust remains plugin registration only; capability adds only `dialog:allow-save` and `fs:allow-write-file`, while the save dialog dynamically scopes the chosen file. Native platform save dialogs supply existing-file overwrite confirmation; application separately prohibits any selected input target. Cancel does not serialize/write and is not an error. Full target path is retained only in current session/technical detail and shown after confirmed success as specified.

**Проверка:** `npm run typecheck`, `npm run lint`, `npm test` (46 tests), `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, Stage 1 corpus verifier и `git diff --check` прошли. Export tests cover UTF-8 declaration, reparse, one merged track, point removal, metadata/waypoint/route/root/track/point extension preservation, deterministic namespace collision renaming and mixed GPX 1.0/1.1 corpus assembly. Workflow tests cover filename suggestion, neutral dialog cancellation, source overwrite rejection and safe write failure; reducer tests prove completed state occurs only on explicit successful outcome.

**Parity и intentional changes:** output retains the Python invariant of one named merged track, separate ordered source segments, `Merged from N tracks`, untouched retained point values and UTF-8. Fixed filenames, silent overwrite, swallowed write failure and false success are intentionally replaced by native Save As and confirmed-write success. Unlike Python, canonical metadata/namespaces/extensions are preserved according to PD-001.

**Отклонения и ограничения:** native Save As/overwrite confirmation and read-only target still require target-platform manual acceptance; browser cannot exercise Tauri IPC. An independent GUI GPX viewer was not available, so independent consumption is represented by XML corpus verification plus parse → export → reparse tests. Multiple conflicting top-level metadata records cannot coexist in valid GPX; deterministic primary-metadata policy is documented, while transferable secondary waypoints/routes/extensions are retained. Atomic temporary-file replacement is not provided by the selected official API and was not added as custom Rust logic.

## Стадия 9. Performance, memory and Windows UX hardening

**Цель:** измерить реальные границы до выбора Rust или алгоритмической оптимизации.

**Входы:** end-to-end app, 10k/50k/100k/250k+ point datasets and target Windows hardware.

**Выходы:** recorded timings/peak memory/worker transfer/render/cancel latency; accepted performance budget; only evidence-driven fixes such as Leaflet Canvas, compact worker payload or detector optimization; accessibility/basic keyboard and recovery checks.

**Заменяет:** неподтверждённые предположения о производительности Python/multiprocessing/Folium.

**Ручная проверка:** UI remains interactive during detection; reruns/cancellation do not leak workers/memory; large render can pan/zoom; export remains correct. Если budget не достигнут — отдельный ADR решает algorithm improvement before Rust/WASM fallback.

## Стадия 10. Packaging, release candidate and migration acceptance

**Цель:** выдать обычный Windows installer и доказать, что Python больше не нужен пользователю.

**Входы:** accepted end-to-end application, icons/metadata/signing material, release policy.

**Выходы:** signed NSIS per-user installer, start-menu/desktop shortcut policy, WebView2 mode, clean uninstall, release checks, user-facing quick guide, acceptance report against invariants/fixtures.

**Заменяет:** PyInstaller one-file release and write-next-to-exe model.

**Ручная проверка:** clean Windows VM without Python/Node/Rust: install, launch from shortcut, open/process/review/save, reopen result, uninstall; verify no sidecar/localhost; user GPX survives uninstall. Test offline install explicitly if required by stage 1 decision.

После acceptance Python остаётся в истории/tag или отдельной `legacy/` policy, но удаление/архивация — отдельная явно разрешённая задача. Auto-update, macOS signing/notarization и offline maps остаются последующими stages, не блокирующими Windows v1, если product decisions не говорят иначе.

## Сводка заменяемой функциональности

| Stage | Основная замена |
| ---: | --- |
| 1 | Нет: acceptance evidence |
| 2 | Desktop shell/build foundation |
| 3 | `gpxpy` parse/serialize contract |
| 4 | Python processing services |
| 5 | multiprocessing/progress |
| 6 | folder discovery + CLI parameters |
| 7 | Folium + CLI segment selection |
| 8 | fixed-path GPX export/error handling |
| 9 | unmeasured performance assumptions |
| 10 | PyInstaller distribution |
