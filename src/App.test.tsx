import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./components/ReviewWorkspace", () => ({ ReviewWorkspace: () => null }));

import { App } from "./App";

describe("App", () => {
  it("renders the native GPX workflow empty state", () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain("Подготовка GPX-треков");
    expect(markup).toContain("Открыть GPX-файлы");
    expect(markup).toContain("Треки не загружены");
    expect(markup).toContain("Как пользоваться");
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).not.toContain("Сохранить результат");
  });
});
