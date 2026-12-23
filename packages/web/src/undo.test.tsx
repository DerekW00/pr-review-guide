import type { UnitView } from "@prg/core";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api.js";
import { areaQuestion, withCards } from "./cards.fixtures.js";
import { setRect } from "./layout.fixtures.js";
import {
  currentPath,
  fixtureHunk,
  hunkEl,
  idle,
  media,
  openApp,
  panel,
  regionOf,
  withStatus,
} from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

const session = fixtureHunk("src/session.ts");
const util = fixtureHunk("src/util.ts");
const NOTHING = "There is no mark to take back here.";

const twoInFile: UnitView = {
  ...stackView,
  layers: stackView.layers.map((layer, index) =>
    index > 0
      ? layer
      : {
          ...layer,
          stops: layer.stops.map((stop, at) =>
            at > 0 ? stop : { ...stop, hunks: [0, 1].map((occurrence) => ({ ...session, part: { ...session.part, occurrence } })) },
          ),
        },
  ),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string) => panel().getByRole("button", { name });

describe("undo of the last mark", () => {
  it.each([
    ["the button", 1440],
    ["the button", 390],
    ["the key u", 1440],
  ])("with %s at %i px takes back that mark and goes to its hunk", async (how, width) => {
    media(width);
    const page = await openApp(stackView);
    await page.user.keyboard("2");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    if (how === "the key u") await page.user.keyboard("u");
    else await page.user.click(button("Undo"));
    await idle();
    expect(page.undone()).toEqual([{ action: "withdraw", parts: [session.part] }]);
    expect(currentPath()).toBe("src/session.ts");
    expect(document.activeElement).toBe(hunkEl(session));
    expect(panel().getByText("Taken back: line 12 in session.ts, now no mark")).toBeDefined();
    expect(panel().queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("takes back every hunk of a file mark and goes to the first one", async () => {
    const page = await openApp(twoInFile);
    await page.user.click(screen.getByRole("button", { name: "Mark the whole file (2 with no mark)" }));
    await page.user.click(screen.getAllByRole("button", { name: "I have a gap here" }).find((each) => each.closest(".file-marks"))!);
    await idle();
    await page.user.click(button("Undo"));
    await idle();
    expect(page.undone()).toEqual([
      { action: "withdraw", parts: [session.part, { ...session.part, occurrence: 1 }] },
    ]);
    expect(currentPath()).toBe("src/session.ts");
    expect(panel().getByText("Taken back: 2 hunks in session.ts, now no mark")).toBeDefined();
  });

  it("names the mark that the hunk has again", async () => {
    const page = await openApp(withStatus(stackView, [session.part], "gap"), {
      take: (view, { action }) => {
        if (action === "mark") return withStatus(view, [session.part], "explained");
        return action === "withdraw" ? withStatus(view, [session.part], "gap") : view;
      },
    });
    await page.user.keyboard("k1");
    await idle();
    await page.user.keyboard("u");
    await idle();
    expect(panel().getByText("Taken back: line 12 in session.ts, now gap")).toBeDefined();
  });

  it("is one undo for one press, also when the key is held or the button is hit twice", async () => {
    const page = await openApp(stackView, { slow: ["withdraw"] });
    await page.user.keyboard("2");
    await idle();
    fireEvent.click(button("Undo"), { detail: 2 });
    fireEvent.keyDown(document.body, { key: "u", repeat: true });
    expect(page.undone()).toHaveLength(0);
    fireEvent.keyDown(document.body, { key: "u" });
    fireEvent.keyDown(document.body, { key: "u" });
    await idle();
    await page.next();
    expect(page.undone()).toHaveLength(1);
  });

  it("waits for a running save, and a mark waits for a running undo", async () => {
    const page = await openApp(stackView, { slow: ["mark", "withdraw"] });
    await page.user.keyboard("2u");
    expect(page.undone()).toHaveLength(0);
    expect(panel().getByText("Saving…")).toBeDefined();
    await page.next();
    await page.user.keyboard("u1");
    expect(page.marks()).toHaveLength(1);
    await page.next();
  });

  it("says that the mark was not taken back, not that it was not saved", async () => {
    const page = await openApp(stackView, { slow: ["withdraw"] });
    await page.user.keyboard("2");
    await idle();
    await page.user.keyboard("u");
    await page.next(({ fail }) => fail(new ApiError("This part changed on GitHub. Reload the page.")));
    expect(hunkEl(session).textContent).toContain("This part changed on GitHub. Reload the page.");
    expect(panel().getByText("Mark not taken back: line 12 in session.ts")).toBeDefined();
    await page.user.keyboard("u");
    await page.next(({ fail }) => fail(new TypeError("Failed to fetch")));
    expect(panel().getByText(/^No reply\. The mark may be taken back\. Reload to check: line 12/)).toBeDefined();
  });

  it("does not pull a reader out of a text field", async () => {
    const view = withCards({ area: { ...areaQuestion, part: util.part } }, stackView);
    const page = await openApp(view, { slow: ["withdraw"] });
    await page.user.keyboard("2");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    await page.user.keyboard("u");
    const field = screen.getByRole("textbox", { name: "Your answer" });
    await page.user.type(field, "umbrella");
    await page.next();
    expect(document.activeElement).toBe(field);
    expect(page.undone()).toHaveLength(1);
  });
});

describe("the mark of the current hunk", () => {
  const TAKE_BACK = "Take back this mark";

  it.each([1440, 390])("can be taken back after a reload at %i px", async (width) => {
    media(width);
    const page = await openApp(withStatus(stackView, [session.part], "gap"));
    expect(panel().queryByRole("button", { name: TAKE_BACK })).toBeNull();
    await page.user.keyboard("k");
    expect(button(TAKE_BACK).closest('[role="group"]')).toBeNull();
    await page.user.click(button(TAKE_BACK));
    await idle();
    expect(page.undone()).toEqual([{ action: "withdraw", parts: [session.part] }]);
    expect(currentPath()).toBe("src/session.ts");
    expect(panel().queryByRole("button", { name: TAKE_BACK })).toBeNull();
  });

  it("is taken back by u only while the hunk is in view", async () => {
    const page = await openApp(withStatus(stackView, [session.part], "gap"));
    vi.stubGlobal("innerHeight", 900);
    await page.user.keyboard("k");
    setRect(regionOf(session), 700, 2000);
    await page.user.keyboard("u");
    expect(page.undone()).toEqual([]);
    expect(panel().getByText("Brought hunk into view. Press again to take back its mark.")).toBeDefined();
    setRect(regionOf(session), 60, 900);
    await page.user.keyboard("u");
    expect(page.undone()).toHaveLength(1);
  });

  it("says that there is nothing to take back on a hunk with no mark", async () => {
    const page = await openApp(stackView);
    await page.user.keyboard("u");
    expect(page.undone()).toEqual([]);
    expect(panel().getByText(NOTHING)).toBeDefined();
  });

  it("stays when the unit has ended, and u does nothing", async () => {
    const page = await openApp({ ...withStatus(stackView, [session.part], "gap"), endState: "can_explain" });
    await page.user.keyboard("ku");
    expect(page.undone()).toEqual([]);
    expect(panel().queryByRole("button", { name: TAKE_BACK })).toBeNull();
  });
});
