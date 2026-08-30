import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./components/ReviewWorkspace", () => ({ ReviewWorkspace: () => null }));

import { App } from "./App";

describe("App", () => {
  it("renders the native GPX workflow empty state", () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain("Prepare GPX tracks");
    expect(markup).toContain("Open GPX files");
    expect(markup).toContain("No tracks loaded");
    expect(markup).not.toContain("Save result");
  });
});
