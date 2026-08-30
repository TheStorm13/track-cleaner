# GPX Cleaner

Это инструмент для очистки и обработки GPX-треков. Программа объединяет треки, упрощает маршруты, визуализирует их и помогает находить и удалять "плохие"
сегменты, такие как случайные петли или лишние отрезки.

## Возможности

- 🔗 Объединение нескольких треков в один
- ✂️ Упрощение треков с определенной точностью
- 📉 Выявление замкнутых "петель" (плохих сегментов) и их визуализация
- ❌ Интерактивный выбор и удаление нежелательных сегментов
- 🌍 Генерация интерактивных HTML-карт с треками и результатами

## Быстрый старт

**Скачайте готовые сборки приложения** в разделе [Релизы](https://github.com/TheStorm13/track-cleaner/releases).

## Установка из исходного кода

1. Клонируйте репозиторий.

2. Установите зависимости.

3. Запустите приложение.

   ```bash
    git clone https://github.com/TheStorm13/track-cleaner.git
    cd track-cleaner
    pip install -r requirements.txt
    python -m src.main
   ```

## Новый desktop shell

Миграция на Tauri 2 + React + TypeScript выполняется по стадиям. Python-приложение выше остаётся рабочим эталоном, а текущий desktop shell пока не содержит GPX-функциональности.

Требуются Node.js 20.19+ или 22.12+ и системные зависимости Tauri/Rust для целевой платформы.

```bash
npm install
npm run tauri dev
```

Проверки стадии shell:

```bash
npm run typecheck
npm run lint
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --no-bundle
```
