# Архитектура будущего desktop-приложения

Статус: рекомендуемая целевая архитектура, 30 августа 2026 года.

Основание: [current-application.md](current-application.md) и [migration-invariants.md](migration-invariants.md), затем исходный Python-код. Это проектирование, а не начало реализации.

## 1. Executive summary

Рекомендуется **Tauri 2 + React + TypeScript**, причём вся прикладная и GPX-логика находится в framework-independent TypeScript, тяжёлый поиск петель выполняется одним Web Worker, а Rust ограничен стандартным bootstrap-кодом и регистрацией официальных Tauri-плагинов. В поставке нет Python, sidecar, localhost-сервера, базы данных и пользовательских Rust-команд.

Это самый простой качественный вариант для данного репозитория. Алгоритмы слияния, сортировки, упрощения, Haversine, поиска и вырезания невелики и переносимы. Основной риск находится не в языке вычислений, а в корректном round-trip GPX: текущий Python-код уже теряет metadata, namespaces и extensions при пересоздании контейнеров. Поэтому TypeScript безопасен только при XML-first модели, golden fixtures и явном контракте сохранения данных; библиотека «GPX → GeoJSON» как канонический parser не подходит.

Целевая совместимость — зафиксированные полезные инварианты, а не подтверждённые дефекты: сломанный multiprocessing, off-by-one режима 2, глобальное удаление совпадающих точек и ложные сообщения об успехе должны быть исправлены осознанно.

Уверенность в рекомендации: **88%**. Она снизится, если обязательным окажется побайтовое сохранение произвольного XML, файлы в сотни мегабайт или точное воспроизведение неизвестной релизной версии `gpxpy`.

## 2. Architecture decision

### Рассмотренные варианты

- **A — TypeScript core:** React → application/domain TypeScript → XML adapter; Web Worker для детектора; официальные Tauri-плагины для ОС.
- **B — Python sidecar:** React → Tauri IPC → упакованный Python-процесс → существующая логика.
- **C — Rust core:** React → `invoke` → Rust domain/XML core.

Оценка: 5 — лучше для данного проекта, 1 — хуже. Для критериев риска GPX высокая оценка означает более управляемый путь к корректности, а не автоматическую гарантию.

| Критерий | Вес | A: TS | B: Python sidecar | C: Rust | Репозиторно-специфическое основание |
| --- | ---: | ---: | ---: | ---: | --- |
| 1. Сложность миграции | 5 | 4 | 3 | 2 | TS требует переноса малых алгоритмов; sidecar требует нового IPC/процесса; Rust — полного переноса и моста. |
| 2. Объём переписывания | 4 | 3 | 5 | 2 | B переиспользует код, но текущий детектор и CLI всё равно непригодны; A/C переписывают core. |
| 3. Долгосрочная поддержка | 5 | 5 | 2 | 3 | A оставляет один язык прикладной логики; B сохраняет Python и добавляет TS/Rust; C делит UI и core. |
| 4. Скорость разработки с Codex | 3 | 5 | 3 | 3 | TS-модель и UI доступны в одном контексте; sidecar усложняет диагностику; Rust требует больше bridge-кода. |
| 5. Число языков | 4 | 5 | 1 | 3 | A: TS + минимальный generated Rust; B: TS/Python/Rust; C: TS/Rust. |
| 6. Упаковка | 5 | 5 | 1 | 5 | Sidecar требует Python runtime/заморозки и resource/target management. |
| 7. Windows-установка | 5 | 5 | 2 | 5 | A/C — штатный Tauri bundle; B добавляет AV, quoting, lifecycle и архитектуры sidecar. |
| 8. Сложность запуска | 4 | 5 | 1 | 5 | A/C — один процесс приложения; B запускает и контролирует child process. |
| 9. Отладка | 4 | 5 | 2 | 3 | A — один JS debugger; B — граница процессов/логов; C — Rust + invoke boundary. |
| 10. Обработка ошибок | 4 | 5 | 2 | 4 | A использует typed results; B сериализует ошибки IPC; C хорош, но требует маппинга Rust → TS. |
| 11. GPX-совместимость | 5 | 4 | 4 | 4 | Ни один вариант не гарантирует её: текущий gpxpy-object pipeline уже теряет данные. A может хранить XML tree. |
| 12. Metadata | 5 | 5 | 3 | 4 | XML-first A позволяет переносить неизвестное; B требует серьёзной переделки текущих реконструкторов. |
| 13. Timestamps | 5 | 5 | 4 | 5 | В A исходный lexical XML остаётся в source tree, а нормализованное время — отдельным полем. |
| 14. Elevation | 4 | 5 | 5 | 5 | Число/отсутствие легко моделируются во всех вариантах. |
| 15. Namespaces | 5 | 5 | 3 | 4 | A сохраняет префиксы/URI в XML tree; текущий merge не копирует `nsmap`. |
| 16. GPX extensions | 5 | 5 | 3 | 4 | A не обязан понимать extension, чтобы сохранить его DOM-поддерево. |
| 17. Файлы | 4 | 5 | 2 | 4 | A напрямую использует dialog + fs plugins; B передаёт пути через IPC; C пишет команды без необходимости. |
| 18. CPU | 3 | 3 | 3 | 5 | Rust быстрее потенциально; реальный bottleneck не измерен, а текущий алгоритм до O(n³). |
| 19. Память больших GPX | 3 | 3 | 2 | 4 | A хранит XML + domain projection; B добавляет копии между процессами; Rust может быть компактнее. |
| 20. Progress | 3 | 5 | 2 | 4 | Worker messages проще sidecar protocol; Rust events тоже возможны, но добавляют bridge. |
| 21. Cancellation | 4 | 5 | 2 | 4 | Worker можно кооперативно остановить/terminate; child process cancellation сложнее. |
| 22. UI responsiveness | 5 | 5 | 4 | 5 | Worker у A изолирует детектор; B/C тоже не блокируют при корректной async-границе. |
| 23. macOS позже | 2 | 5 | 2 | 5 | A/C используют штатную кроссплатформенность Tauri; sidecar надо собирать и подписывать отдельно. |
| 24. Новый сопровождающий | 5 | 5 | 1 | 3 | A имеет прямые зависимости и одну доменную модель; B требует знания трёх стеков. |
| **Взвешенный итог / максимум 505** |  | **475** | **264** | **398** | Баллы ориентировочные; решающими являются runtime/build simplicity и XML-first сохранность. |

### Выбор

Выбран **вариант A**. Sidecar не даёт достаточной страховки: он переиспользует также дефекты, потерю metadata, проблемный multiprocessing и незакреплённые зависимости. Rust core преждевременен: измерений нет, алгоритм сначала надо сделать корректным и профилировать. Архитектура A сохраняет возможность позднее заменить только реализацию `LoopDetector` на Rust/WASM, не меняя React, workflow или GPX-модель.

## 3. Architecture diagram

```text
Пользователь / Windows
        │
        ▼
┌──────────────────────────── Tauri desktop process ────────────────────────────┐
│                                                                              │
│  WebView                                                                     │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ React UI                                                              │  │
│  │ workspace, controls, progress, errors, Leaflet map                    │  │
│  └──────────────────────────────┬─────────────────────────────────────────┘  │
│                                 │ actions / immutable view models             │
│  ┌──────────────────────────────▼─────────────────────────────────────────┐  │
│  │ Application workflow (TypeScript)                                     │  │
│  │ open → parse → sort → merge → simplify → detect → select → export    │  │
│  └───────────────┬───────────────────────┬────────────────────────────────┘  │
│                  │                       │                                   │
│        ┌─────────▼──────────┐   request │ progress/result                    │
│        │ GPX core (TS)      │           ▼                                   │
│        │ model + algorithms │   ┌────────────────────┐                      │
│        └─────────┬──────────┘   │ one Web Worker     │                      │
│                  │              │ loop detection     │                      │
│        ┌─────────▼──────────┐   └────────────────────┘                      │
│        │ XML adapter (TS)   │                                                │
│        │ source tree ↔ core │                                                │
│        └────────────────────┘                                                │
│                                                                              │
│  Official JS plugins                minimal generated Rust/bootstrap          │
│  dialog + fs ──────────────────────► Tauri runtime / capability enforcement   │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │ selected input paths / chosen output
                                        ▼
                                  Native filesystem
```

Нет HTTP, localhost, sidecar или второго backend-процесса. Worker — поток WebView, а не скрытый сервис.

## 4. Минимальные слои и зависимости

Архитектура состоит из четырёх практических зон, а не textbook-набора интерфейсов на каждый класс.

| Зона | Ответственность | Может зависеть от | Не должна зависеть от |
| --- | --- | --- | --- |
| `app` + `features` | Workflow, reducer, вызов use cases, перевод domain errors в UI-состояния | `domain`, `gpx`, `workers`, `platform` | Leaflet internals внутри workflow; GPX-алгоритмы внутри компонентов |
| `components` | React-представление: workspace, forms, status, map adapters | serializable view models и callbacks из `app` | XML tree, filesystem paths как полномочия, алгоритмы обработки |
| `domain` + `gpx` | Каноническая модель, сортировка, merge, simplify, distance, cut, parse/serialize mapping | platform-neutral TypeScript и XML dependency только в `gpx/xml` | React, Leaflet, Tauri |
| `platform` + `workers` | Native dialogs/fs; граница фонового вычисления | Tauri plugin APIs / Worker API; domain message contracts | React-компоненты и глобальный store |

В небольшом приложении не нужны отдельные repository/service/controller/DTO слои. Публичные функции модулей и несколько discriminated unions дают достаточные границы.

### Граница React и прикладной логики

- **React:** отображает состояние, собирает валидируемые параметры, инициирует действия, показывает progress/error и преобразует map view model в слои.
- **Framework-independent TypeScript:** сортировка, merge, упрощение, Haversine с явным радиусом, подготовка к экспорту, применение выбранных диапазонов и все правила валидации.
- **Web Worker:** только CPU-тяжёлый loop detector и его внутренние структуры. Он импортирует тот же domain-модуль, но не React/Tauri/XML/Leaflet.
- **Tauri/native:** выбор путей, чтение/запись выбранных файлов, lifecycle и bundle. Никаких GPX-решений.
- **Rust:** стандартный `src-tauri` bootstrap и регистрация plugins; пользовательской прикладной логики не нужно.

## 5. GPX data strategy

### 5.1 Концептуальная модель

Модель должна одновременно позволять надёжные вычисления и сохранять нераспознанный XML. Канонический документ — не GeoJSON и не массив Leaflet coordinates.

| Сущность | Обязательные данные |
| --- | --- |
| `GpxDocument` | stable document id, source file descriptor, GPX version, creator, root namespace declarations, source XML tree, metadata, waypoints, routes, ordered tracks, parse diagnostics, dirty/transform state |
| `Metadata` | name, description, author/copyright/link/keywords/bounds/time; исходное timestamp text + нормализованный instant при возможности; unknown elements/attributes/extensions |
| `Track` | stable id, name/description/number/type/link, ordered segments, unknown attributes/elements/extensions и ссылка на соответствующий source node |
| `TrackSegment` | stable id, ordered points, unknown attributes/elements/extensions и source node |
| `TrackPoint` | stable id, latitude/longitude, optional elevation, optional parsed time и исходный time text, все стандартные GPX point fields, extension subtree, source node identity |
| `DetectedLoop` | stable id, source segment id, inclusive start/end point indices или point ids, path length, closure distance, render coordinates; не отдельный GPX-документ |
| `SelectedSegment` | loop id и selected boolean; selection never uses visible array index as identity |
| `ProcessingOptions` | simplify distance, min/max loop length, closure threshold, explicit units and validated ranges |
| `ProcessingResult` | merged document, simplified document, detected loops, result document/projection, per-file warnings, counts/timings |

`SourceFileDescriptor` хранит display name и path только пока открыт проект в памяти. Отдельно хранить абсолютные пути на диске не нужно; сохраняется лишь необязательный `lastDirectory` в настройках, если это позднее потребуется.

### 5.2 Source tree и domain projection

Рекомендуется **generic XML parser/builder с `preserveOrder` + наша GPX projection**:

1. Весь XML разбирается в namespace-aware, order-preserving lossless-enough tree.
2. Из tree строится typed projection стандартных полей GPX, нужных алгоритмам.
3. Неизвестные элементы, атрибуты, namespace declarations и extension subtrees остаются в tree.
4. Трансформации оперируют stable point/node identities и создают план изменений: reorder/copy/remove известных track/segment/point nodes.
5. Serializer применяет изменения к клонированному source tree, а не строит GPX целиком из урезанного DTO.

Это **семантический**, а не побайтовый round-trip: XML declaration, whitespace, quote style, attribute order или namespace prefix spelling могут измениться. Требование побайтовой идентичности для неизменённых частей не выводится из текущего приложения и заметно усложнило бы решение.

При merge нескольких документов один output root неизбежно требует политики конфликтующих namespace prefixes и metadata. Все namespace URI, нужные перенесённым nodes/extensions, должны быть объявлены в output; коллизии prefix → URI переименовываются детерминированно. Для GPX 1.0/1.1 версия output выбирается явным правилом, а не default библиотеки.

### 5.3 Сравнение XML-подходов

| Подход | Оценка для проекта |
| --- | --- |
| Dedicated GPX JS library | Удобен для чтения координат, но большинство популярных пакетов ориентированы на GeoJSON/просмотр и не доказывают сохранение unknown XML/extensions. Не выбирать без fixture-based round-trip spike. |
| `DOMParser` + `XMLSerializer` | Хорошо сохраняет неизвестные nodes/namespaces и доступен в WebView, но DOM nodes нельзя передавать в Worker через structured clone; ручные namespace/order transformations и тестирование становятся многословными. Пригоден как fallback. |
| Generic XML parser + builder | Лучший баланс: serializable plain data, order/attributes/namespaces можно сохранять, browser/TS friendly, удобно тестировать. Требует собственной GPX projection и строгой конфигурации parser/builder. |
| GeoJSON canonical model | Отвергнут: теряет GPX metadata, segments, timestamps/elevation semantics, namespaces/extensions. GeoJSON-подобные координаты допустимы только как render view model. |

Предпочтительный кандидат для implementation spike — **`fast-xml-parser`** с `preserveOrder: true`, сохранением attributes, отключённым автоматическим coercion значений и одинаковой parser/builder-конфигурацией. Документация заявляет browser/ESM поддержку и сохранение namespace prefixes/order, но не обещает идеальный round-trip любого GPX. До окончательной фиксации зависимости он обязан пройти corpus GPX 1.0/1.1, Garmin/unknown extensions, mixed namespaces, repeated elements, empty elements, entities и malformed input. Если spike не проходит, переходить на `DOMParser`/`XMLSerializer`, сохраняя ту же domain API.

`gpxpy` умеет GPX 1.0/1.1 и хранит extensions как ElementTree nodes, но его object model не полностью эквивалентен XML schema; extensions GPX 1.0 при сериализации игнорируются. Более того, текущий проект создаёт новые root/track/segment и не переносит `nsmap`, поэтому Python sidecar сам по себе не решает сохранность.

### 5.4 Обязательный parser/serializer contract

- GPX 1.0 и 1.1; root version auto-detection с понятной ошибкой при unsupported version.
- Все tracks, segments, points, routes и waypoints в исходном порядке.
- Точные lat/lon string values должны либо сохраняться, либо сериализоваться по документированному правилу без ненужной потери precision.
- `ele` отсутствует отдельно от `0`; отрицательная elevation не нормализуется.
- Timestamp хранит исходный text и, если валиден, parsed instant/offset. Экспорт неизменённого времени не должен менять lexical value без причины.
- Root и локальные namespace declarations, prefixed names, unknown attributes/elements и `<extensions>` на document/metadata/track/segment/point уровнях.
- Корректная диагностика malformed XML, invalid coordinates, duplicate/conflicting declarations и encoding. Файл с ошибкой не блокирует остальные.
- Защита от опасных/неограниченных entity expansions; внешние entities не нужны.
- Экспорт валидного UTF-8 XML; semantic reparse equality и независимая GPX schema/consumer проверка на fixtures.

## 6. Map strategy

Выбран **Leaflet + React-Leaflet**.

Leaflet уже является underlying map model текущего Folium UI и напрямую покрывает polyline, layer groups, click, fit bounds, zoom/pan и styling selected overlays. MapLibre полезен для vector tiles, custom styles, GPU-heavy rendering и сложного cartography, которых здесь нет; он добавит style/tile-source complexity и больший conceptual surface.

В карту передаётся только `MapViewModel`:

- ordered track polylines: `{ segmentId, positions: [lat, lon][], variant }`;
- detected overlays: `{ loopId, positions, label, selected }`;
- before/after layer sets и bounds;
- callbacks `onLoopToggle(loopId)` и view controls.

Map components никогда не получают source XML и не меняют canonical GPX. Selection хранится application state по `loopId`; стиль линии является производным. Для крупных tracks сначала профилируются SVG и Leaflet `preferCanvas`; decimation только для preview не должна менять export/domain points. Базовые OSM tiles требуют сеть и соблюдение tile usage policy; offline maps в v1 не входят.

## 7. Worker and concurrency strategy

Используется **один persistent module Web Worker**, лениво создаваемый при первом анализе. Это проще worker pool, избегает repeated startup и поддерживает последовательные reruns с новыми параметрами. Одновременно выполняется максимум один detector job; новый запуск сначала отменяет старый.

```text
UI/application thread                         loop-detector.worker
       │  analyze {jobId, segments, options}          │
       ├──────────────────────────────────────────────►│
       │                                               │ validate / scan
       │◄──────── progress {jobId, completed, total} ──┤
       │◄──────── result {jobId, loops, timings} ──────┤
       │                                               │
       ├── cancel {jobId} ────────────────────────────►│ cooperative flag
       └── terminate worker if it does not yield       │ hard fallback
```

Вход worker — компактные serializable arrays сегментов: `segmentId` и для каждой точки `pointId`, latitude, longitude. Elevation/time/extensions не нужны детектору и не копируются. Первоначально допустимы plain arrays; при profiling transfer overhead можно перейти на typed arrays, не меняя domain contract.

Результат — ranges с source segment/point identity, distances и deterministic order, но не GPX/XML. Progress основан на реально завершённых outer-loop iterations (или segments), throttled, монотонен и не притворяется точным временем. Cancellation проверяется на границах outer loop и периодически внутри long inner loop. Ошибки возвращаются discriminated message `{ type: "error", jobId, code, safeMessage, diagnostic }`; stale job messages игнорируются.

Worker не может получать DOM nodes: structured clone их не поддерживает. Один worker достаточно; pool не вводится до профилирования.

## 8. Performance strategy

- **Тривиальны/линейны:** validation, сортировка документов `O(D log D)` после извлечения времени, merge, simplification, cutting и render projection — обычно `O(P)`.
- **Потенциально заметны на UI thread:** чтение больших файлов, XML parse/serialize и построение/обновление тысяч Leaflet vertices. Сначала они остаются async workflow; если профили покажут long tasks, XML parse/projection также переносится в отдельный worker, но не заранее.
- **Главный риск:** рабочая семантика loop detector — квадратичная по pairs и до `O(n³)` из-за линейной проверки пересечений; текущая программа это не измеряла, потому что dispatch сломан.
- **Память:** raw string/bytes, XML tree, domain projection, merged/simplified variants и Worker clone могут сосуществовать. Для десятков мегабайт это уже значимо. После каждого stage освобождать ненужные raw buffers и не создавать шесть полных map copies.

Не задаётся неподтверждённый «максимум точек». В stage профилирования нужны representative buckets: примерно 10k, 50k, 100k, 250k+ points и реальные multi-file наборы; измерять read, parse, projection, simplify, worker transfer, detect, render, serialize, peak memory и cancellation latency на целевом Windows hardware. Rust рассматривается только если корректный TS detector после алгоритмических улучшений всё ещё не укладывается в согласованный UX budget.

## 9. State strategy

React built-in `useReducer` + узкий Context для session/workflow достаточно. Leaflet view state, hover, открытые panels и form drafts остаются локальными компонентам. Redux/Zustand и database не нужны.

### Session/application state

- selected file descriptors and per-file load status;
- validated processing options;
- phase: `idle | loading | ready | processing | review | exporting | completed | failed`;
- parsed inputs and current `ProcessingResult` references;
- detected loops and `Set<loopId>` selection;
- real progress `{stage, completed?, total?, cancellable}`;
- export suggestion/last result;
- user-safe errors and diagnostic records for the current session.

Derived values — selected count, result preview, bounds, canExport — вычисляются, а не дублируются. Canonical GPX не кладётся в несколько contexts.

### Persistent state

В v1 можно не сохранять ничего. Позднее допустим небольшой versioned JSON в app config: last directory, last valid options, window preferences. GPX и результаты не являются database records. **SQLite не нужна.**

## 10. Tauri/native strategy

### Классификация Rust responsibilities

| Ответственность | Класс | Решение |
| --- | --- | --- |
| Bootstrap приложения и регистрация plugins | **REQUIRED** | Минимальный generated Rust Tauri; это framework plumbing. |
| Application lifecycle/window creation | **REQUIRED** | Конфигурация Tauri, без custom domain commands. |
| Installer/bundling | **REQUIRED** | Tauri CLI/config, не прикладной Rust. |
| File dialogs | **OPTIONAL в Rust, выбран JS plugin** | `@tauri-apps/plugin-dialog`; custom command не нужен. |
| Read/write selected files | **OPTIONAL в Rust, выбран JS plugin** | `@tauri-apps/plugin-fs` по path из dialog, с узкими permissions. |
| Filesystem permissions/capabilities | **REQUIRED config** | Tauri capability JSON/TOML; не custom Rust. |
| App configuration | **OPTIONAL** | v1 in-memory; позднее store plugin/малый JSON, если появится реальная настройка. |
| Native menus | **OPTIONAL, deferred** | Основной workflow не нуждается в menu commands. |
| Updates | **OPTIONAL, deferred** | Plugin updater позже, после signing/release infrastructure. |
| Computation | **UNNECESSARY** | TypeScript + worker. |
| GPX parsing | **UNNECESSARY** | TypeScript XML adapter. |
| Loop detection | **UNNECESSARY initially** | Worker; Rust только после profiling/ADR. |

Итого: **почти нулевой custom Rust реалистичен**. Rust существует в сборке Tauri, но application/domain logic отсутствует.

### Capabilities / least privilege

Нужны:

- dialog `open` для multi-select `.gpx` и `save` для output;
- fs `readFile` только для путей, явно выбранных в dialog;
- fs `writeFile` только для пути, выбранного в save dialog;
- main window only.

Не нужны shell, process execution, broad recursive filesystem, network backend, arbitrary home/documents access или sidecar permissions. Нужно проверить точную semantics scoped access выбранного Tauri 2 dialog/fs plugin в implementation spike; нельзя заменять её глобальным `$HOME/**` scope ради удобства.

## 11. Native file workflow

1. `Open GPX files` вызывает native multi-file dialog с GPX filter.
2. Cancel ничего не меняет. Выбранные paths передаются platform adapter; UI получает только descriptors/status.
3. Files читаются как bytes через fs plugin. Encoding declaration/BOM учитываются parser strategy; legacy Latin-1 fallback сохраняется только если fixtures подтверждают необходимость, с warning.
4. Каждый файл parse/validates независимо. Частичный успех разрешён; пользователь видит пропущенные файлы до processing.
5. Application сортирует документы, merge/simplify/detect и показывает review.
6. `Save result as…` открывает native save dialog. Suggested name: для одного input `<stem>-cleaned.gpx`, для нескольких `merged-tracks-cleaned.gpx`; пользователь может изменить.
7. Cancel оставляет review state. Выбранный существующий файл подтверждает overwrite нативным dialog/явным prompt согласно фактическому API; приложение не молча пишет в случайный path.
8. Serializer готовит UTF-8 bytes, fs adapter записывает их и только после успешного completion показывает успех.

Абсолютные пути живут только в текущей session. Input никогда не изменяется. Промежуточные `merged_tracks.gpx` и `simplified_track.gpx` по умолчанию не пишутся: это internal preview states; при необходимости debug export можно добавить позже как явную функцию.

## 12. Application workflow / UX architecture

Одна desktop workspace, без router и отдельных страниц:

- **Initial:** пояснение и `Open GPX files`.
- **Loaded:** список файлов с parse status, summary, параметры, `Analyze`, remove/reopen.
- **Processing:** map сохраняет последний стабильный preview либо placeholder; stage/progress, `Cancel` только для действительно cancellable work.
- **Review:** основной map, before/after toggle, detected overlay list, select/deselect, select all/none, option rerun, counts, `Save as`.
- **Exporting/completed:** короткий real status; после успеха path и действия `Save another copy`/`Open new files`.
- **Partial/error:** inline per-file warnings; blocking error panel только когда продолжить нельзя.

Map — главный region, controls/sidebar — второй. Нет wizard-навигации: пользователь должен менять selection и сразу видеть preview. Выбранные диапазоны применяются по stable ids, не по UI numbering.

## 13. Error model

Достаточен один discriminated `AppError`:

| Code | User-visible message | Diagnostic detail |
| --- | --- | --- |
| `FILE_READ_ERROR` | Какой файл не удалось прочитать; остальные можно продолжить | path, OS/plugin cause |
| `GPX_PARSE_ERROR` | Файл не является корректным XML/GPX, line/column если безопасно | parser cause, file id, location |
| `INVALID_GPX` | Конкретная понятная проблема: нет root, bad coordinate/version | validation issues |
| `PROCESSING_ERROR` | Этап не завершён; исходные файлы не изменены | stage, jobId, stack/cause |
| `EXPORT_ERROR` | Файл не сохранён; предложить другой path/retry | target path, serializer/fs cause |
| `CANCELLED` | Нейтральное состояние, не error toast | stage/jobId only |

Технический stack, raw XML и полные paths не показываются в основном сообщении. В dev console/diagnostic copy можно включать version, stage, cause и sanitized path. Ошибка одного input — warning; отсутствие любого valid input — blocking. Не создавать hierarchy классов ошибок без необходимости.

## 14. Progress and cancellation

| Stage | Indicator | Progress | Cancel |
| --- | --- | --- | --- |
| Loading/read | stage + file count | `completed files / total` | Между файлами; отдельное чтение обычно слишком короткое |
| Parsing | stage + file count | по завершённым файлам, не fake byte % | Между файлами |
| Sorting/Merging | обычно без отдельного spinner | слишком быстро для честного % | Нет |
| Simplifying | stage; count only for very large input | processed segments/points если workerized | Обычно нет в v1 |
| Detecting loops | stage + determinate progress | completed outer iterations/total, throttled | Да, cooperative + terminate fallback |
| Preparing preview | short indeterminate stage только если реально видим | нет | Нет |
| Exporting | indeterminate + stage | нет, если fs API не даёт bytes written | Cancel не обещать после начала write |

Короткие этапы не должны мерцать: UI показывает indicator после небольшого delay, но stage всё равно есть в state/diagnostics.

## 15. Proposed repository structure

Существующий Python остаётся на месте до конца миграции. Новое приложение после scaffold stage:

```text
src/
  main.tsx                         # React entrypoint
  app/
    App.tsx                        # single workspace shell
    sessionReducer.ts              # workflow state machine/reducer
    workflow.ts                    # open/analyze/export orchestration
  components/
    Workspace.tsx                  # main screen composition
    FileList.tsx
    ProcessingControls.tsx
    LoopList.tsx
    StatusAndErrors.tsx
    map/
      TrackMap.tsx                 # React-Leaflet adapter
      mapViewModel.ts              # domain → render-only data
  domain/
    model.ts                       # GPX/domain entities and stable ids
    distance.ts                    # Haversine contract
    sortDocuments.ts
    merge.ts
    simplify.ts
    loopDetector.ts                # pure detector, worker-callable
    cut.ts
    processingOptions.ts
  gpx/
    parse.ts                       # XML tree → typed projection
    serialize.ts                   # transformation plan → output XML
    xml.ts                         # isolated parser/builder configuration
    validate.ts
  workers/
    loop-detector.worker.ts
    loopDetectorClient.ts          # request/progress/cancel/error protocol
    protocol.ts
  platform/
    files.ts                       # dialog/fs wrappers and file workflow boundary
  styles/
    app.css
src-tauri/
  src/lib.rs                       # minimal generated plugin setup only
  capabilities/default.json       # least-privilege dialog/fs permissions
  tauri.conf.json                  # window, bundle, icons, installer
tests/
  fixtures/gpx/                    # curated/golden GPX corpus
  domain/                          # algorithm parity tests
  gpx/                             # parse/serialize round-trip tests
docs/                              # audit, architecture, migration, ADRs
```

`types/`, `services/`, `utils/`, `hooks/`, `pages/` не создаются заранее. Общий тип живёт рядом с владельцем; новый каталог появляется только при нескольких реальных файлах.

## 16. Dependency plan

| Dependency | Role | Почему platform/API недостаточен | Class |
| --- | --- | --- | --- |
| `react`, `react-dom` | UI composition/state | Нужен declarative desktop UI | runtime |
| `typescript` | type checking/contracts | JavaScript не проверяет model/message boundaries | dev/build |
| `vite`, React plugin | dev/build and Worker bundling | Tauri не является frontend bundler | dev/build |
| `@tauri-apps/api` | Tauri JS runtime API | Browser API не даёт native desktop integration | runtime |
| `@tauri-apps/plugin-dialog` | native open/save | `<input type=file>` не даёт полноценный native path/save workflow Tauri | runtime |
| `@tauri-apps/plugin-fs` | read/write selected paths | WebView sandbox не пишет произвольный chosen output | runtime |
| `leaflet`, `react-leaflet` | map and React binding | Canvas/SVG map controls/tiles вручную — лишняя реализация | runtime |
| `fast-xml-parser` (provisional) | order/namespace-aware XML tree + builder | DOM is usable, but serializable ordered plain tree simplifies transformations/tests; dependency accepted only after spike | runtime |
| test runner already selected with scaffold (likely Vitest) | unit/golden tests | Algorithms/XML need automated compatibility checks | dev-only |
| ESLint + formatter, if scaffold standardizes them | static checks/format | Project needs reproducible checks | dev-only |

Не добавлять state library, Redux, database, date library, Haversine package, generic utility library, XML→GeoJSON package или worker-pool package. Haversine — маленькая pure function с зафиксированным радиусом; timestamps хранят lexical value и используют platform parsing только там, где contract это разрешает.

## 17. Packaging architecture

- Tauri production build создаёт установленное GUI-приложение, shortcut/start-menu entry, metadata, icons и uninstaller.
- Для первого consumer release выбран **NSIS per-user installer**: привычный `.exe`, без обязательных admin rights, гибче для consumer UX. MSI оставить для будущих managed enterprise deployments, где нужен Windows Installer policy.
- Внутреннее writable storage не нужно для GPX. Если позже появятся preferences/logs, использовать Tauri app config/data directory, никогда directory установленного executable.
- Python/Node/npm не поставляются. Node нужен только build machine; Rust/Tauri compile в native binary. Web assets встроены.
- Windows использует WebView2. Начать с default `downloadBootstrapper` ради малого installer; перед release решить offline-install requirement. Для полностью offline аудитории перейти на `offlineInstaller`, осознанно увеличив bundle.
- Нужны `.ico`/Tauri icon set, product name, version, publisher, identifiers, license/URLs и code-signing certificate для доверия Windows. Signing — release requirement, не application layer.
- Uninstall удаляет program files/shortcuts. User-selected GPX/output никогда не удаляются; небольшие app config/logs можно оставить или удалить по документированной installer policy.

## 18. Future updates

Auto-update **архитектурно подготовить, но не включать в первый release**. Стабилизировать signing, release channels, hosting и rollback policy раньше updater. В v1 версия видна в About/diagnostics, обновление устанавливается новым подписанным installer. Позднее официальный Tauri updater добавляется без изменения domain architecture и с отдельной capability/signature policy.

## 19. Known architectural risks

1. **XML round-trip:** `fast-xml-parser` — кандидат, не доказательство. Namespace collisions, mixed content, entity handling и builder formatting требуют spike/golden corpus.
2. **Неопределённая product semantics:** audit не отвечает, пересекает ли detector границы input segments, как исправлять duplicate removal и надо ли сохранять всю неизвестную metadata.
3. **Нет Python regression suite/fixtures:** parity придётся доказывать через вручную зафиксированные examples, invariants и differential scripts на доступном Python reference, не через существующую suite.
4. **Loop detector:** после исправления он может быть слишком медленным на реальных tracks; перенос сломанного dispatch не даёт baseline.
5. **Memory:** XML tree + projections + transformed variants + worker copies могут быть тяжёлыми для very large files.
6. **Map tiles:** online OSM tiles создают network/privacy/usage-policy dependency; offline maps deferred.
7. **Encoding/time:** Latin-1 fallback, timezone-less timestamps и exact threshold floats требуют explicit fixtures.
8. **Tauri path permissions:** dialog-granted path scope нужно подтвердить на Windows/macOS в spike; broad scopes запрещены.

### Risk controls

- Самый ранний technical milestone — GPX corpus и parse/serialize spike до UI/domain migration.
- Stable IDs и source-node mapping отделяют исправление XML adapter от algorithms/map.
- Worker boundary изолирует detector и допускает поздний Rust/WASM replacement.
- Каждая миграционная стадия имеет вручную проверяемый output; Python остаётся read-only reference до acceptance.

## 20. Product decisions requiring user input

Только решения, которые нельзя честно вывести из кода:

1. **Preservation policy:** принять рекомендуемое «семантически сохранять все неизвестные metadata/extensions/namespaces, насколько возможно», хотя legacy их теряет, или требовать воспроизведения потерь.
2. **Loop/cut semantics:** детектировать строго внутри каждого исходного segment (рекомендуется) или через границы segments; удалять только выбранные source ranges (рекомендуется) или сохранять legacy global coordinate/elevation deletion.
3. **Scale/offline constraints:** ожидаемый верхний размер/point count и обязательна ли установка/карта без интернета. Это влияет на profiling budget, WebView2 bundle mode и future offline tiles, но не на основной выбор A.
4. **Near-term macOS:** нужен ли подписанный/notarized macOS release вскоре после Windows; код кроссплатформенный, но release work заметен.

Исправление подтверждённых crash/off-by-one/false-success defects, выбор Leaflet, отсутствие DB/sidecar и TypeScript core не требуют голосования.

## 21. Intentionally deferred work

- Любой scaffold, React/TS/Rust код и installation dependencies.
- Visual styling/design system и подробные screen mockups.
- Algorithm optimization и Rust/WASM detector.
- Offline maps, map tile caching и custom tile provider.
- Auto-update implementation, signing automation, telemetry/crash reporting.
- Persistent projects/history, database, cloud sync и accounts.
- Native menus beyond what usability testing proves necessary.
- Exact serializer library lock until fixture spike passes.
- Replacing/removing Python before migration acceptance.

## 22. Проверенные внешние предпосылки

- Tauri 2 official dialog API возвращает path(s), а content читается/пишется отдельным fs plugin; capability permissions поддерживают раздельные dialog/fs commands и path scopes.
- Tauri Windows bundle поддерживает NSIS/MSI и configurable WebView2 bootstrapper/offline/fixed runtime modes.
- Leaflet поддерживает interactive polylines, layer groups, Canvas renderer и `fitBounds`, что закрывает текущий map contract.
- Web Worker обменивается structured-clone data; DOM nodes не cloneable, поэтому worker contract должен быть plain data/typed arrays.
- `fast-xml-parser` поддерживает browser/ESM, attributes, namespace-prefixed keys, parse/build и `preserveOrder`, но round-trip limitations всё равно валидируются fixtures.
- `gpxpy` официально описывает GPX 1.0/1.1 и extensions, но прямо предупреждает, что object model не полностью эквивалентна XML schema.

Источники, проверенные 30 августа 2026 года: Tauri 2 documentation и official plugins workspace, Leaflet documentation/source examples, MDN Web Workers/structured clone, `fast-xml-parser` documentation, официальный репозиторий `gpxpy`.
