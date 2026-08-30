# Architecture decision records

Статус: accepted recommendations, 30 августа 2026 года. Решения могут быть пересмотрены только новым evidence/ADR; реализация в этой задаче не выполнялась.

## ADR-001: TypeScript core вместо Python sidecar или Rust core

**Decision**  
Где должна находиться прикладная/GPX-логика нового приложения.

**Context**  
Текущий Python core мал, но содержит сломанный multiprocessing detector, неоднозначную сериализацию, потерю metadata и незакреплённые зависимости. Desktop UI уже требует TypeScript; отдельный backend/server продукту не нужен. Производительность на реальных GPX не измерена.

**Alternatives**  
A) TypeScript core + Web Worker; B) packaged Python sidecar; C) Rust core behind Tauri `invoke`; hybrid per operation.

**Chosen approach**  
Вся application/domain logic — framework-independent TypeScript. Один Web Worker выполняет detector. Tauri/Rust не содержит domain logic.

**Reason**  
Самый малый runtime/build/IPC surface, один язык прикладной логики, простой debugging и достаточная производительность до доказательства обратного. Sidecar переиспользует не только ценность, но и legacy risks; Rust преждевременен.

**Consequences**  
Алгоритмы переписываются и покрываются fixture tests. Python отсутствует в shipped app. Поздняя замена только `LoopDetector` на Rust/WASM допустима после profiling и отдельного ADR.

## ADR-002: XML-first GPX parse/serialize

**Decision**  
Как читать, изменять и снова экспортировать GPX без ненужной потери данных.

**Context**  
Нужны GPX 1.0/1.1, metadata, timestamps, elevation, multiple tracks/segments, namespaces и vendor/unknown extensions. Текущий код пересоздаёт containers и теряет многое; GeoJSON недостаточен. `gpxpy` object model также не полностью равен XML schema.

**Alternatives**  
Dedicated GPX JS library; generic XML parser/builder + own projection; browser DOMParser/XMLSerializer; canonical GeoJSON.

**Chosen approach**  
Order-preserving generic XML tree + typed GPX domain projection + source-node identities/transformation plan. Provisional library — `fast-xml-parser` with `preserveOrder`, preserved attributes/namespaces and disabled value coercion; dependency фиксируется только после corpus spike. DOMParser/XMLSerializer — fallback.

**Reason**  
Unknown XML survives even when domain does not understand it; plain tree testable/serializable; algorithms get strict types without reducing canonical data to coordinates.

**Consequences**  
Нужен собственный mapping/validation/namespace-collision policy. Гарантия семантическая, не byte-for-byte. GPX library, которая умеет только read/GeoJSON, неприемлема. XML/DOM nodes никогда не передаются worker.

## ADR-003: Leaflet + React-Leaflet вместо MapLibre

**Decision**  
Map stack для live review.

**Context**  
Нужны polylines, overlays, selected state, clicks, zoom/pan, fit bounds и before/after layers. Vector tile styling/3D/GPU cartography не требуются. Folium уже генерирует Leaflet maps.

**Alternatives**  
Leaflet directly; Leaflet + React-Leaflet; MapLibre GL; generated Folium HTML.

**Chosen approach**  
Leaflet + React-Leaflet, с render-only `MapViewModel`; при необходимости `preferCanvas` после profiling.

**Reason**  
Минимальный feature/surface match, знакомая модель текущего UI и меньше configuration complexity, чем MapLibre.

**Consequences**  
Canonical GPX остаётся вне карты. Online tiles требуют provider/usage policy и сеть; offline maps deferred. React-Leaflet — небольшая дополнительная runtime dependency ради lifecycle integration.

## ADR-004: Один persistent Web Worker

**Decision**  
Как loop detection не блокирует UI.

**Context**  
Рабочая семантика detector потенциально O(n³); текущий ProcessPool path сломан. Нужны progress, cancellation и deterministic results. Pool до измерений не обоснован.

**Alternatives**  
Main UI thread; worker per run; one persistent worker; worker pool; Rust command.

**Chosen approach**  
Один лениво созданный persistent module worker, один active job, plain/typed serializable point payload, throttled real progress, cooperative cancel плюс terminate fallback.

**Reason**  
Изолирует CPU work с минимальным lifecycle/protocol complexity и оставляет pure detector testable вне worker.

**Consequences**  
Нужны job ids, stale-message rejection и worker restart. DOM/XML не cloneable и не входит в payload. Pool/Rust требуют profiling evidence и нового ADR.

## ADR-005: Built-in React state вместо global state library

**Decision**  
Как хранить session/workflow state.

**Context**  
Одно окно и один linear-but-editable workflow; нет accounts, server cache, collaboration или persistent projects.

**Alternatives**  
Local state only; `useReducer` + narrow Context; Redux/Zustand/MobX; database-backed state.

**Chosen approach**  
Один application reducer/context для session state; temporary map/form/hover state локально; derived state вычисляется.

**Reason**  
Достаточно явная state machine без новой dependency и boilerplate.

**Consequences**  
Если profiling обнаружит чрезмерные rerenders, contexts можно разделить по потребителям; это не повод заранее вводить store. SQLite/database не нужны.

## ADR-006: Почти нулевой custom Rust

**Decision**  
Граница Rust в Tauri 2.

**Context**  
Tauri требует Rust bootstrap/runtime, но official JS plugins покрывают dialog/fs. Ни computation, ни GPX parser не требуют native privileges.

**Alternatives**  
Custom commands для файлов и processing; official plugins; Rust domain core.

**Chosen approach**  
Только generated bootstrap, plugin registration и framework configuration. Ноль custom Rust application commands в v1.

**Reason**  
Устраняет ручной IPC/model duplication/error translation и сохраняет Rust surface понятным разработчику TypeScript.

**Consequences**  
`src-tauri` всё равно компилируется и поддерживается как Tauri plumbing. Любой custom command требует конкретной невозможности official plugin/API и отдельного review.

## ADR-007: Native dialogs + official fs plugin

**Decision**  
Как приложение получает input и пишет output.

**Context**  
Пользователь ожидает normal Windows open/save. Browser file APIs не дают полного Tauri path/save workflow; broad filesystem access и fixed folders не нужны.

**Alternatives**  
Fixed watched directory; HTML file input/download; custom Rust commands; dialog + fs JS plugins; Python sidecar paths.

**Chosen approach**  
Official Tauri dialog plugin выбирает multiple input paths / one save path; fs plugin читает/пишет только user-selected paths под least-privilege capabilities.

**Reason**  
Native UX без custom commands, sidecar и broad scope. Input never overwritten; Save As делает output намеренным.

**Consequences**  
Paths живут только в session, а UI показывает безопасные display names. Exact dialog-granted scope semantics валидируются на Windows/macOS; shell/process permissions запрещены.

## ADR-008: Single workspace, no router and no database

**Decision**  
Общая UX/application shape.

**Context**  
Workflow — open → options → analyze → select → preview → save. Separate pages скрывают map/context и усложняют возврат к selection. Persistent structured records отсутствуют.

**Alternatives**  
Wizard/routes; multi-window; single workspace; saved-project database.

**Chosen approach**  
Одна workspace с phase-driven regions и live map. Session in memory; optional small preferences JSON later.

**Reason**  
Соответствует короткой задаче пользователя и минимизирует navigation/state synchronization.

**Consequences**  
Нет React Router/SQLite. Close loses current unsaved session in v1; если product потребует resumable projects, это отдельная feature/ADR.

## ADR-009: NSIS per-user installer; updater deferred

**Decision**  
Первая Windows distribution/update strategy.

**Context**  
Целевая аудитория — обычные Windows users. MSI полезен преимущественно для managed enterprise distribution. Updater требует signing, hosted manifests/artifacts и rollback policy.

**Alternatives**  
Portable exe; MSI; NSIS per-machine; NSIS per-user; updater in v1.

**Chosen approach**  
Signed NSIS per-user installer. Default WebView2 bootstrapper, если product не требует offline install. Auto-update architecturally prepared but implemented after stable release/signing pipeline.

**Reason**  
Нормальный consumer install без admin requirement и минимальная release complexity.

**Consequences**  
Clean-VM and WebView2 tests обязательны. Offline requirement может переключить bundle на offline WebView2 installer и увеличить размер. Enterprise MSI и updater deferred.
