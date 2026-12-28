import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrollToLine } from "./hunk-geometry.js";
import { setRect } from "./layout.fixtures.js";
import { useSteadyFolds } from "./use-steady-folds.js";

const scrolled = vi.fn<(to: ScrollToOptions) => void>();

function Page({ pane }: { readonly pane: string }) {
  useSteadyFolds();
  return (
    <div className={pane}>
      <button type="button" aria-expanded="true">
        Fold
      </button>
    </div>
  );
}

async function press(before: number, after: number): Promise<void> {
  const button = screen.getByRole("button");
  setRect(button, before, before + 24);
  await act(async () => {
    button.click();
    setRect(button, after, after + 24);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

beforeEach(() => {
  scrolled.mockClear();
  vi.stubGlobal("scrollBy", scrolled);
});
afterEach(() => vi.unstubAllGlobals());

describe("useSteadyFolds", () => {
  it("scrolls by as much as the pressed row moved", async () => {
    render(<Page pane="code-pane" />);
    await press(300, 180);
    expect(scrolled.mock.calls).toEqual([[{ top: -120, behavior: "instant" }]]);
  });

  it("scrolls nothing when the row stayed, or when it is in a panel at the side", async () => {
    const { unmount } = render(<Page pane="code-pane" />);
    await press(300, 300);
    unmount();
    render(<Page pane="companion" />);
    await press(300, 180);
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe("scrollToLine", () => {
  it("puts the line a little above the middle", () => {
    const line = document.createElement("span");
    setRect(line, 1000, 1020);
    scrollToLine(line);
    expect(scrolled).toHaveBeenCalledWith({ top: 1000 - (window.innerHeight - 20) * 0.4, behavior: "instant" });
  });
});
