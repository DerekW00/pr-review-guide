import type { Depth, GuideView, PartKey, ReadingView, UnitView } from "@prg/core";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApi } from "./api.js";
import { SETTLE_MS } from "./current-hunk.js";
import { guide, session, use, util } from "./guide.fixtures.js";
import { setRect } from "./layout.fixtures.js";
import { readAllText } from "./reading-time.js";
import { currentPath, idle, media, openApp, panel, regionOf, withStatus } from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

type OpenGuide = Extract<GuideView, { state: "open" }>;

const [helper, callers, lifetime] = guide.stops;
if (!helper || !callers || !lifetime) throw new Error("three sections are expected");

const reading: ReadingView = {
  keptIn: { host: "my-server", folder: "~/pr-records/widgets" },
  resume: null,
  flagged: [],
  readStops: [],
  explained: [],
};
const view: UnitView = { ...stackView, guide, reading };
const left = (stopId: string, leftAt: number | null) => ({ stopId, leftAt, day: "2026-12-23" });
const returned = (fields: Partial<ReadingView> = {}, base = view): UnitView => ({
  ...base,
  reading: { ...reading, resume: left("g3", 3), ...fields },
});

const CALLERS = "1. Start at the callers";
const LIFETIME = "2. Then the lifetime";
const HELPER = "3. Rename in the helper";
const KEPT = /^prg keeps your reading time on/;
const NOT_READ = /^Not read to the end:/;

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = () => within(screen.getByRole("region", { name: "Guide" }));
const openNames = () =>
  page()
    .getAllByRole("button", { expanded: true })
    .map((each) => each.textContent)
    .filter((name) => /^\d\. /.test(name ?? ""));
const backAt = () => document.getElementById("back-at");
const endOf = (section: number) => within(page().getByRole("group", { name: `End of section ${section}` }));
const block = () => {
  const found = screen.getByText("Reading time", { selector: "summary" }).closest("details");
  if (!found) throw new Error("no block");
  return within(found);
};
const said = (text: string) => screen.getAllByRole("status").some((each) => each.textContent === text);
const marked = (parts: readonly PartKey[], base = view) => withStatus(base, parts, "explained");

const frame = () => act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));

async function readOn(stopId: string): Promise<void> {
  const section = document.getElementById(`section-${stopId}`);
  if (section) setRect(section, 0, 5000);
  fireEvent.pointerMove(window);
  await frame();
}

const details = () => within(document.querySelector<HTMLElement>(".unit-more")!);

describe("the time to read a unit", () => {
  it.each<[Depth, number, string]>([
    ["Skim", 0, "about 30 min to read all of it · from size"],
    ["Standard", 5, "about 30 min to read all of it · from size and your last 5 Skim and Standard units"],
    ["Critical", 12, "about 30 min to read all of it · from size and your last 12 Deep and Critical units"],
  ])("says for %s and %i units where it comes from", (depth, units, text) => {
    expect(readAllText({ depth, minutes: { shown: 30, units } })).toBe(text);
  });

  it("shows it in the header in place of the range", async () => {
    await openApp({ ...view, minutes: { shown: "over_90", units: 0 } });
    expect(document.querySelector(".depth-tag")?.textContent).toBe("Critical · more than 90 min");
    expect(details().getByText("more than 90 min to read all of it · from size")).toBeDefined();
    expect(screen.queryByText(/\d+ to \d+ min/)).toBeNull();
  });
});

describe("the titles of a stack", () => {
  const titles = () =>
    [...document.querySelectorAll(".unit-more li")]
      .map((row) => row.querySelector(".stack-title")?.textContent?.trim());

  it("are in the details of a unit with a guide, with control characters as text", async () => {
    const [bottom, ...above] = view.layers;
    if (!bottom) throw new Error("a stack is expected");
    await openApp({ ...view, layers: [{ ...bottom, title: "a\u2066b" }, ...above] });
    expect(titles()).toEqual(["a\\u2066b", "Use the new keys"]);
  });
});

describe("a return to a unit with reading times", () => {
  it("opens the section that the server names, says so, and marks nothing", async () => {
    const app = await openApp(returned());
    expect(openNames()).toEqual([LIFETIME]);
    expect(currentPath()).toBe("src/session.ts");
    expect(backAt()?.querySelector("p")?.textContent).toBe("You left at section 2 on 2026-12-23.");
    expect(screen.queryByText(/^You are back/)).toBeNull();
    expect(app.marks()).toEqual([]);
  });

  it("numbers the section as the page does, not as the guide file does", async () => {
    await openApp(returned({ resume: left("g1", 1) }));
    expect(openNames()).toEqual([HELPER]);
    expect(page().getByText("You left at section 3 on 2026-12-23.")).toBeDefined();
  });

  it("goes there also when a stray mark is set, at the first hunk with no mark", async () => {
    const stops = [callers, { ...lifetime, hunks: [session.part, util.part] }];
    const base = { ...view, guide: { ...guide, stops } };
    await openApp(marked([session.part], returned({ resume: left("g3", 2) }, base)));
    expect(openNames()).toEqual([LIFETIME]);
    expect(currentPath()).toBe("src/util.ts");
  });

  it("says that the last section was read when the page opens another one", async () => {
    await openApp(returned({ resume: left("g3", 2) }));
    expect(openNames()).toEqual([LIFETIME]);
    expect(page().getByText("You read section 1 to the end on 2026-12-23. This is section 2.")).toBeDefined();
  });

  it("keeps the place during the visit when the server names another one", async () => {
    const app = await openApp(returned());
    app.server.view = returned({ resume: left("g2", 2) });
    await app.user.keyboard("j");
    await app.user.click(page().getByRole("button", { name: LIFETIME }));
    await app.user.keyboard("k");
    expect(page().getByText("You left at section 2 on 2026-12-23.")).toBeDefined();
  });

  it("says that the section has changed when its first hunk is gone", async () => {
    await openApp(returned({ resume: left("g3", null) }));
    expect(page().getByText("You left on 2026-12-23. That section has changed.")).toBeDefined();
    expect(currentPath()).toBe("src/session.ts");
  });

  it("follows the marks as before with no reading data", async () => {
    await openApp(marked([use.part]));
    expect(currentPath()).toBe("src/session.ts");
    expect(page().getByText(/^You are back at section 2/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Start from the top" })).toBeNull();
  });

  it("starts from the top on its button, with one section open and no mark", async () => {
    const app = await openApp(returned());
    await app.user.click(page().getByRole("button", { name: "Start from the top" }));
    expect(openNames()).toEqual([CALLERS]);
    expect(currentPath()).toBe("src/use.ts");
    expect(document.activeElement).toBe(page().getByRole("region", { name: CALLERS }));
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(backAt()).toBeNull();
    expect(app.marks()).toEqual([]);
  });

  it("has no such button when it is at the top already", async () => {
    await openApp(returned({ resume: left("g2", 2) }));
    expect(page().getByText("You left at section 1 on 2026-12-23.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Start from the top" })).toBeNull();
  });
});

describe("the marks after a return", () => {
  const clock = () => {
    const time = { at: 10_000 };
    return { time, now: () => time.at };
  };

  it("marks nothing until the page has been still for a moment", async () => {
    const { time, now } = clock();
    const app = await openApp(returned(), { now });
    await frame();
    time.at += SETTLE_MS - 1;
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([]);
    expect(panel().getByText("Moved to where you left")).toBeDefined();
    time.at += 1;
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([{ action: "mark", part: session.part, mark: "explained" }]);
  });

  it("takes one mark for the hunk that is current, and no second one for a double press", async () => {
    const stops = [callers, { ...lifetime, hunks: [session.part, util.part] }];
    const { time, now } = clock();
    const app = await openApp(returned({ resume: left("g3", 2) }, { ...view, guide: { ...guide, stops } }), { now });
    await frame();
    time.at += SETTLE_MS;
    fireEvent.keyDown(document.body, { key: "1" });
    fireEvent.keyDown(document.body, { key: "1" });
    await waitFor(() => expect(app.marks()).toHaveLength(1));
    await idle();
    fireEvent.keyDown(document.body, { key: "1" });
    expect(app.marks()).toEqual([{ action: "mark", part: session.part, mark: "explained" }]);
  });

  it.each([
    ["is out of view", [2000, 2300]],
    ["shows less than half", [700, 1400]],
  ])("marks nothing while the hunk %s", async (_name, [top = 0, bottom = 0]) => {
    const { time, now } = clock();
    const app = await openApp(returned(), { now });
    await frame();
    time.at += SETTLE_MS;
    vi.stubGlobal("innerHeight", 900);
    setRect(regionOf(session), top, bottom);
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([]);
    expect(panel().getByText("Brought hunk into view. Press again to mark.")).toBeDefined();
    setRect(regionOf(session), 100, 400);
    await frame();
    time.at += SETTLE_MS;
    await app.user.keyboard("1");
    expect(app.marks()).toHaveLength(1);
  });

  it("marks nothing in a unit that has ended", async () => {
    const app = await openApp({ ...returned(), endState: "can_explain" });
    expect(currentPath()).toBe("src/session.ts");
    await app.user.keyboard("1234");
    expect(app.marks()).toEqual([]);
  });

  it("does not move the current hunk when an answer about the time arrives", async () => {
    const app = await openApp(returned(), {
      time: async () => ({ ...reading, resume: left("g2", 2), flagged: [{ stopId: "g2", area: "auth" }] }),
    });
    await readOn("g3");
    fireEvent(window, new Event("pagehide"));
    await screen.findAllByText(NOT_READ);
    expect(app.times.length).toBeGreaterThan(0);
    expect(currentPath()).toBe("src/session.ts");
    expect(openNames()).toEqual([LIFETIME]);
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([{ action: "mark", part: session.part, mark: "explained" }]);
  });
});

describe("an answer about the time while the reader reads", () => {
  it("keeps the code at its place on the screen when a line above it appears", async () => {
    const app = await openApp(returned(), {
      time: async () => ({ ...reading, flagged: [{ stopId: "g2", area: "auth" }] }),
    });
    vi.spyOn(window, "scrollY", "get").mockReturnValue(800);
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    regionOf(session).getBoundingClientRect = () =>
      new DOMRect(0, backAt()?.querySelector(".not-read") ? 120 : 100, 500, 300);
    await readOn("g3");
    fireEvent(window, new Event("pagehide"));
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, 20));
    expect(app.times).toHaveLength(1);
  });
});

describe("the sections not read to the end", () => {
  const flagged = [
    { stopId: "g1", area: "auth" },
    { stopId: "g2", area: "raised by a model" },
  ];

  it("names them in page order on a return, and those before it at the end of a section", async () => {
    await openApp(returned({ flagged }));
    const text = "Not read to the end: 1. Start at the callers (raised by a model), 3. Rename in the helper (auth)";
    expect(backAt()?.textContent).toContain(text);
    expect(endOf(2).getByText(/You can stop here/).parentElement?.textContent).toBe(
      "You can stop here. Not read to the end: 1. Start at the callers (raised by a model)",
    );
  });

  it("names three at most and counts the rest", async () => {
    const stops = [0, 1, 2, 3, 4].map((at) => ({ ...callers, id: `s${at}`, title: `Part ${at}` }));
    const many: OpenGuide = { ...guide, stops, concepts: [] };
    const all = stops.map(({ id }) => ({ stopId: id, area: "auth" }));
    await openApp(returned({ resume: left("s0", 1), flagged: all }, { ...view, guide: many }));
    expect(backAt()?.querySelector(".not-read")?.textContent).toBe(
      "Not read to the end: 1. Part 0 (auth), 2. Part 1 (auth), 3. Part 2 (auth) and 2 more",
    );
    expect(endOf(1).getByText(/You can stop here/).parentElement?.textContent).toBe("You can stop here.");
  });

  it("names them also on a return to the first section", async () => {
    await openApp(returned({ resume: left("g2", 2), flagged }));
    expect(openNames()).toEqual([CALLERS]);
    expect(backAt()?.querySelector(".not-read")?.textContent).toMatch(NOT_READ);
  });

  it("is not above the code on a first visit", async () => {
    await openApp({ ...view, reading: { ...reading, flagged } });
    expect(backAt()).toBeNull();
  });

  it("shows control characters of a title and an area as text", async () => {
    const stops = [{ ...callers, title: "a\u2066b" }];
    const fields = { resume: left("g2", 1), flagged: [{ stopId: "g2", area: "c\u202ed" }] };
    await openApp(returned(fields, { ...view, guide: { ...guide, stops, concepts: [] } }));
    expect(backAt()?.querySelector(".not-read")?.textContent).toContain("1. a\\u2066b (c\\u202Ed)");
  });
});

describe("the end of a section with no mark", () => {
  it("shows the next section and that the reader can stop, and goes on without a mark", async () => {
    const app = await openApp(view);
    expect(endOf(1).getByText("You can stop here.")).toBeDefined();
    expect(endOf(1).queryByText(/is marked/)).toBeNull();
    await app.user.click(endOf(1).getByRole("button", { name: "Next: Then the lifetime" }));
    expect(openNames()).toEqual([LIFETIME]);
    await app.user.click(endOf(2).getByRole("button", { name: "Next: Rename in the helper" }));
    expect(endOf(3).getByRole("button", { name: "End this unit" })).toBeDefined();
    expect(app.marks()).toEqual([]);
  });

  it("says each thing once when the marks are complete", async () => {
    const app = await openApp(view);
    await app.user.keyboard("1");
    await idle();
    expect(endOf(1).getAllByText(/marked/)).toHaveLength(1);
    expect(endOf(1).getAllByText("You can stop here.")).toHaveLength(1);
    expect(endOf(1).getAllByRole("button")).toHaveLength(1);
  });

  it("goes past a later section that is marked", async () => {
    await openApp(marked([session.part]));
    expect(endOf(1).getByRole("button", { name: "Next: Rename in the helper" })).toBeDefined();
  });

  it("goes on in a unit that has ended and offers no second end", async () => {
    const app = await openApp({ ...marked([use.part, session.part, util.part]), endState: "can_explain" });
    await app.user.click(endOf(1).getByRole("button", { name: "Next: Then the lifetime" }));
    await app.user.click(endOf(2).getByRole("button", { name: "Next: Rename in the helper" }));
    expect(endOf(3).queryByRole("button", { name: "End this unit" })).toBeNull();
    expect(endOf(3).getByText("You can stop here.")).toBeDefined();
  });
});

describe("a concept that was explained before", () => {
  it("names the day and the unit, and folds nothing", async () => {
    const explained = [{ conceptId: "c1", day: "2026-12-11", unit: "octo/widgets#47" }];
    await openApp(returned({ explained }));
    expect(endOf(2).getByText("Explained on 2026-12-11 in octo/widgets#47.")).toBeDefined();
    expect(endOf(2).queryByText("Answer in your head first.")).toBeNull();
    expect(endOf(2).getByText("Who notices when the end moves?")).toBeDefined();
    expect(endOf(2).getByRole("button", { name: "Show the answer" })).toBeDefined();
  });
});

describe("a section that is read to the end while the reader stays there", () => {
  it("leaves the line at its own end as soon as it has one second for each changed line", async () => {
    const text = `@@ -1 +1,9 @@\n${"+line\n".repeat(9)}`;
    const layers = view.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({
        ...stop,
        hunks: stop.hunks.map((hunk) => (hunk.part.path === "src/use.ts" ? { ...hunk, text } : hunk)),
      })),
    }));
    const time = { at: 10_000 };
    const flagged = [{ stopId: "g2", area: "auth" }];
    const app = await openApp(
      { ...view, layers, reading: { ...reading, flagged } },
      { now: () => time.at, time: async (_view, { sections }) => ({ ...reading, flagged: sections[0]?.endSeen ? [] : flagged }) },
    );
    const section = document.getElementById("section-g2");
    if (section) setRect(section, 0, 500);
    const stay = async (ms: number) => {
      time.at += ms;
      fireEvent.pointerMove(window);
      await frame();
      await frame();
    };
    await stay(0);
    await stay(8000);
    expect(app.times).toEqual([]);
    await stay(1000);
    expect(app.times).toEqual([{ sections: [{ first: use.part, seconds: 9, endSeen: true }], keepalive: false }]);
    expect(endOf(1).getByText(/You can stop here/).parentElement?.textContent).toBe("You can stop here.");
  });
});

describe("where the time is kept", () => {
  it("is in the header until a section of any unit was read to the end", async () => {
    const app = await openApp(view);
    expect(screen.getByText(KEPT).textContent).toBe(
      "prg keeps your reading time on my-server. Turn off",
    );
    app.unmount();
    await openApp({ ...view, reading: { ...reading, readBefore: true } });
    expect(screen.queryByText(KEPT)).toBeNull();
    expect(block().getByText(/The files are in ~\/pr-records\/widgets on my-server\.$/)).toBeDefined();
  });

  it.each<[string, UnitView]>([
    ["reading time is off", { ...stackView, guide }],
    ["there is no guide", { ...stackView, reading }],
    ["the time file cannot be read", { ...view, reading: { ...reading, unreadable: true } }],
  ])("is not in the header when %s", async (_name, shown) => {
    const app = await openApp(shown);
    expect(screen.queryByText(KEPT)).toBeNull();
    await readOn("g2");
    fireEvent(window, new Event("pagehide"));
    expect(app.times).toEqual([]);
  });

  it("says in the block that the time file cannot be read", async () => {
    await openApp({ ...view, reading: { ...reading, unreadable: true } });
    const text = "prg cannot read the time file of this unit in ~/pr-records/widgets on my-server. It keeps no time for it.";
    expect(block().getByText(text)).toBeDefined();
  });

  it("leaves the header while the times cannot be sent, and in the order of the rules", async () => {
    const app = await openApp(view, { time: () => Promise.reject(new Error("no server")) });
    await app.user.click(page().getByText("Rules, files not checked, reading order"));
    await app.user.click(screen.getByRole("radio", { name: "Order from the rules" }));
    expect(screen.queryByText(KEPT)).toBeNull();
    await app.user.click(screen.getByRole("radio", { name: "Order from the model" }));
    expect(screen.getByText(KEPT)).toBeDefined();
    await readOn("g2");
    fireEvent(window, new Event("pagehide"));
    await waitFor(() => expect(screen.queryByText(KEPT)).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the switch and the delete", () => {
  const off = async (before: UnitView): Promise<UnitView> => {
    const { reading: _reading, ...rest } = before;
    return { ...rest, minutes: { shown: 30, units: 0 } };
  };

  it("turns off from the header, forgets the return line and keeps the focus on the page", async () => {
    const app = await openApp(returned(), { readingTime: off });
    await app.user.click(within(screen.getByText(KEPT)).getByRole("button", { name: "Turn off reading time" }));
    await idle();
    expect(app.readingChanges).toEqual([{ on: false }]);
    expect(screen.queryByText(KEPT)).toBeNull();
    expect(backAt()).toBeNull();
    expect(document.activeElement?.className).toBe("unit-header");
    expect(said("Reading time is off.")).toBe(true);
    expect(currentPath()).toBe("src/session.ts");
    const { length } = app.times;
    await readOn("g3");
    fireEvent(window, new Event("pagehide"));
    expect(app.times).toHaveLength(length);
  });

  it("shows an error of the switch in the header where it was pressed", async () => {
    const app = await openApp(view, { readingTime: () => Promise.reject(new Error("The folder cannot be written")) });
    await app.user.click(within(screen.getByText(KEPT)).getByRole("button", { name: "Turn off reading time" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The folder cannot be written");
    expect(alert.closest(".unit-header")).not.toBeNull();
    expect(screen.getByText(KEPT)).toBeDefined();
  });

  it("turns off and on with the same button of the block", async () => {
    const app = await openApp(view, {
      readingTime: async (before, request) => ("on" in request && request.on ? { ...before, reading } : off(before)),
    });
    const button = block().getByRole("button", { name: "Turn off" });
    await app.user.click(button);
    await idle();
    expect(button.textContent).toBe("Turn on");
    expect(document.activeElement).toBe(button);
    expect(block().getByText("Reading time is off. Nothing is measured.")).toBeDefined();
    await app.user.click(button);
    await idle();
    expect(button.textContent).toBe("Turn off");
    expect(app.readingChanges).toEqual([{ on: false }, { on: true }]);
  });

  it("sends what is counted before it turns off", async () => {
    const order: string[] = [];
    const app = await openApp(view, {
      time: async () => {
        await new Promise((done) => setTimeout(done, 20));
        order.push("time");
        return reading;
      },
      readingTime: async (before) => {
        order.push("off");
        return off(before);
      },
    });
    await readOn("g2");
    await app.user.click(block().getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(order).toContain("off"));
    expect(order.at(-1)).toBe("off");
    expect(order).toContain("time");
  });

  it("deletes after one more step, which starts on Keep", async () => {
    const app = await openApp(returned(), { readingTime: async (before) => ({ ...before, reading }) });
    await app.user.click(block().getByRole("button", { name: "Delete all reading times" }));
    expect(app.readingChanges).toEqual([]);
    expect(document.activeElement?.textContent).toBe("Keep");
    await app.user.keyboard("{Enter}");
    expect(app.readingChanges).toEqual([]);
    expect(document.activeElement?.textContent).toBe("Delete all reading times");
    await app.user.keyboard("{Enter}");
    await app.user.click(block().getByRole("button", { name: "Delete" }));
    await idle();
    expect(app.readingChanges).toEqual([{ delete: "all" }]);
    expect(said("The reading times are deleted.")).toBe(true);
    expect(backAt()).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Delete all reading times"));
  });

  it("shows the words of the server when a file stays, with the state after it", async () => {
    const stays = "These files stay: ~/pr-records/widgets/octo__widgets__9.time.json";
    const app = await openApp(returned(), {
      readingTime: async () => {
        app.server.view = view;
        throw new Error(stays);
      },
    });
    await app.user.click(block().getByRole("button", { name: "Delete all reading times" }));
    await app.user.click(block().getByRole("button", { name: "Delete" }));
    expect((await block().findByRole("alert")).textContent).toBe(stays);
    expect(said("The reading times are deleted.")).toBe(false);
    expect(backAt()).toBeNull();
    await app.user.click(block().getByRole("button", { name: "Dismiss" }));
    expect(block().queryByRole("alert")).toBeNull();
  });
});

describe("the requests", () => {
  it("sends the time with keepalive when asked, and reads the answer", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ reading: null })));
    const api = createApi("secret-token", fetcher);
    const sections = [{ first: use.part, seconds: 12, endSeen: true }];
    expect(await api.time("octo/widgets#7", sections, true)).toBeNull();
    await api.time("octo/widgets#7", sections, false);
    expect(fetcher.mock.calls.map(([path, init]) => [path, init?.keepalive])).toEqual([
      ["/api/unit/time", true],
      ["/api/unit/time", undefined],
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      ref: "octo/widgets#7",
      sections,
      concepts: [],
    });
  });

  it("gives the error of the server when a delete is not complete", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: "one file stays" }), { status: 409 }));
    await expect(createApi("secret-token", fetcher).readingTime({ delete: "all" })).rejects.toThrow("one file stays");
  });
});

describe("the rules for the new texts", () => {
  it("holds no score, no claim and no browser storage", async () => {
    const files = ["reading-time.tsx", "use-reading-clock.ts"];
    const code = files.map((file) => readFileSync(resolve(import.meta.dirname, file), "utf8")).join("\n");
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|cookie/);
    const flagged = [{ stopId: "g2", area: "auth" }];
    await openApp(returned({ flagged, explained: [{ conceptId: "c1", day: "2026-12-11", unit: "octo/widgets#47" }] }));
    const texts = [
      document.querySelector(".unit-header .depth-tag")?.textContent,
      document.querySelector(".unit-more")?.textContent,
      screen.getByText(KEPT).textContent,
      backAt()?.textContent,
      document.querySelector(".section-end-next")?.textContent,
      document.querySelector(".reading-time")?.textContent,
    ].join(" ");
    expect(texts).not.toMatch(/%|\b(score|streak|learned|understand|faster|slower|only|safe|ready|approved|LGTM)\b/i);
    expect(window.localStorage.length).toBe(0);
  });

  it.each([1440, 390])("shows the same lines at %i px", async (width) => {
    media(width);
    await openApp(returned({ flagged: [{ stopId: "g2", area: "auth" }] }));
    expect(screen.getAllByText(KEPT)).toHaveLength(1);
    expect(page().getByText("You left at section 2 on 2026-12-23.")).toBeDefined();
    expect(page().getAllByText(NOT_READ).length).toBeGreaterThan(0);
  });
});
