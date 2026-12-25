import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MODEL_LABEL,
  type CiteView,
  type GuideView,
  type HunkView,
  type PartKey,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { DraftsProvider } from "./drafts.js";
import { measureRegions, unhurriedClock } from "./layout.fixtures.js";
import { UnitScreen } from "./unit-screen.js";
import { areaQuestion, compareCard, withCards } from "./cards.fixtures.js";
import { stackView } from "./views.fixtures.js";

const ID = "octo/widgets#7";

type OpenGuide = Extract<GuideView, { state: "open" }>;

const [session, util, use] = stackView.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks)) as [
  HunkView,
  HunkView,
  HunkView,
];

const cite = (part: PartKey, text: string, side: CiteView["side"] = "new", line = 12): CiteView => ({
  pr: part.pr,
  path: part.path,
  side,
  line,
  text,
});

const guide: OpenGuide = {
  state: "open",
  summary: "Sessions end sooner now",
  concepts: [],
  stops: [
    {
      id: "g1",
      kind: "core",
      look: "Each caller passes the key",
      title: "Start at the callers",
      reason: "They show what the keys are for",
      cite: cite(use.part, "+b"),
      hunks: [use.part, util.part],
    },
    {
      id: "g2",
      kind: "core",
      look: null,
      title: "Then the lifetime",
      reason: "Sessions end sooner",
      cite: cite(session.part, "-const ttl = 60;", "old", 230),
      hunks: [session.part],
    },
  ],
  context: [
    { text: "The web app reads this value", cite: cite(session.part, "+const ttl = 30;") },
    { text: "Mobile clients may not", cite: null },
  ],
  question: "What happens to open sessions?",
  raised: { depth: "Critical", reason: "it ends sessions", cite: cite(util.part, "+new") },
};

const guided: UnitView = { ...stackView, guide };

function fakeApi(view: UnitView, act: (action: UnitAction) => Promise<UnitView> = async () => view) {
  const calls: unknown[] = [];
  const actions: UnitAction[] = [];
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    time: async () => null,
    readingTime: async () => {},
    recordPage: () => Promise.reject(new Error("not used")),
    cardAct: () => Promise.reject(new Error("not used")),
    unit: async (id) => {
      calls.push(["unit", id]);
      return view;
    },
    act: (id, action) => {
      calls.push(["act", id, action]);
      actions.push(action);
      return act(action);
    },
  };
  return { api, calls, actions };
}

async function open(view: UnitView, act?: (action: UnitAction) => Promise<UnitView>) {
  const fake = fakeApi(view, act);
  measureRegions();
  render(
    <DraftsProvider>
      <UnitScreen id={ID} api={fake.api} now={unhurriedClock()} />
    </DraftsProvider>,
  );
  await screen.findByRole("form", { name: "End this unit" });
  await waitFor(() => expect(fake.actions).toHaveLength(2));
  await idle();
  return { ...fake, user: userEvent.setup() };
}

const idle = () =>
  waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );

const section = () => screen.getByRole("region", { name: "Guide" });
const chip = (title: string) => within(section()).getAllByTitle(title).map((each) => each.textContent);
const order = () => screen.getByRole("radiogroup", { name: "Reading order" });
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const stopButtons = () =>
  screen.getAllByRole("heading", { level: 3 }).flatMap((heading) => {
    const btn = within(heading).queryByRole("button");
    return btn && btn.hasAttribute("aria-expanded") ? [btn] : [];
  });
const stopNames = () => stopButtons().map((each) => each.textContent);
const button = (name: RegExp) => within(section()).getByRole<HTMLButtonElement>("button", { name });

const RULE_STOPS = [
  "auth (1 hunk, 1 with no mark)",
  "Not placed by a rule (1 hunk, 1 with no mark)",
  "Not placed by a rule (1 hunk, 1 with no mark)",
];
const MODEL_STOPS = ["1. Start at the callers", "2. Then the lifetime"];

describe("guide on the unit page", () => {
  it("has no section for a unit without a guide", async () => {
    await open(stackView);
    expect(screen.queryByRole("region", { name: "Guide" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Reading order" })).toBeNull();
  });

  it.each([
    ["unreadable", "The stored guide cannot be read."],
    ["outdated", "The stored guide is outdated: the pull request changed."],
  ] as const)("says why a %s guide shows nothing", async (state, message) => {
    await open({ ...stackView, guide: { state } });
    expect(screen.queryByRole("region", { name: "Guide" })).toBeNull();
    expect(screen.getByRole("region", { name: "No guide" }).textContent).toContain(`No guide${message} `);
    expect(screen.queryByRole("radiogroup", { name: "Reading order" })).toBeNull();
    expect(stopNames()).toEqual(RULE_STOPS);
  });

  it("puts an open guide above the layers in its own order, and keeps the order from the rules one press away", async () => {
    const { calls, user } = await open(guided);
    expect(calls).toEqual([
      ["unit", ID],
      ["act", ID, { action: "opened" }],
      ["act", ID, { action: "guide_shown", stopId: "g1" }],
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((each) => each.textContent).slice(0, 2)).toEqual([
      "Guide",
      "Rotate session keys",
    ]);
    expect(radio("Order from the rules").checked).toBe(false);
    expect(radio("Order from the model").checked).toBe(true);
    expect(stopNames()).toEqual(MODEL_STOPS);
    await user.click(radio("Order from the rules"));
    expect(stopNames()).toEqual(RULE_STOPS);
    expect(stopButtons().map((each) => each.getAttribute("aria-expanded"))).toEqual(["false", "false", "true"]);
  });

  it("shows the raise, the context and the question with their cites", async () => {
    await open(guided);
    const text = within(section());
    const raise = text.getByText("Critical, raised by a model").closest("details");
    expect(raise?.open).toBe(false);
    expect(raise?.textContent).toContain("it ends sessions");
    expect(text.getByText("Read to answer").closest("p")?.textContent).toBe("Read to answer What happens to open sessions?");
    for (const line of [
      "it ends sessions",
      "The web app reads this value",
      "Mobile clients may not",
      "No line cited",
      "What happens to open sessions?",
    ]) {
      expect(text.getByText(line)).toBeDefined();
    }
    expect(chip("#7 src/util.ts, new line 12")).toEqual(["util.ts:12"]);
    expect(chip("#7 src/session.ts, new line 12")).toEqual(["session.ts:12"]);
    expect(text.getByText("Mobile clients may not").closest("li")?.textContent).toBe(
      "Mobile clients may not No line cited",
    );
  });

  it("labels each model text and keeps the diffs and buttons out from under a model heading", async () => {
    const { user } = await open(guided);
    await user.click(button(/^2\. Then the lifetime/));
    expect(screen.queryByRole("heading", { name: MODEL_LABEL })).toBeNull();
    expect(screen.queryByRole("region", { name: MODEL_LABEL })).toBeNull();
    const blocks = new Set(
      [
        "Sessions end sooner now",
        "Critical, raised by a model",
        "it ends sessions",
        "The web app reads this value",
        "Mobile clients may not",
        "What happens to open sessions?",
        "They show what the keys are for",
        "Each caller passes the key",
        "Sessions end sooner",
      ].map((text) => within(section()).getByText(text).closest<HTMLElement>("[data-model-text]")),
    );
    expect(blocks.size).toBe(3);
    for (const block of blocks) {
      if (!block) throw new Error("a model text stands in no labelled block");
      expect(within(block).getAllByText(MODEL_LABEL)).toHaveLength(1);
      expect(block.querySelector(".hunk, .diff, form, input, .mark-section")).toBeNull();
    }
  });

  it("shows the model stops in the guide's order, one open, and goes back to the rule stops", async () => {
    const { actions, user } = await open(guided);
    expect(stopNames()).toEqual(MODEL_STOPS);
    expect(stopButtons().map((each) => each.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
    expect(within(section()).queryByText("Sessions end sooner")).toBeNull();
    await waitFor(() => expect(actions.at(-1)).toEqual({ action: "guide_shown", stopId: "g1" }));
    await user.click(button(/^2\. Then the lifetime/));
    expect(stopButtons().map((each) => each.getAttribute("aria-expanded"))).toEqual(["true", "true"]);

    const text = within(section());
    for (const line of [
      "They show what the keys are for",
      "2 hunks from #7, #8, 2 with no mark",
      "Sessions end sooner",
      "1 hunk from #7, 1 with no mark",
    ]) {
      expect(text.getByText(line)).toBeDefined();
    }
    expect(chip("#8 src/use.ts, new line 12")).toEqual(["use.ts:12"]);
    expect(chip("#7 src/session.ts, old line 230")).toEqual(["session.ts:230"]);
    expect(screen.getByRole("heading", { level: 2, name: "Rotate session keys" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Use the new keys" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 3, name: "Threads outside the shown hunks" })).toBeDefined();
    const prHeading = screen.getByRole("heading", { level: 2, name: "Rotate session keys" });
    const lastModelStop = stopButtons().at(-1)!;
    expect(lastModelStop.compareDocumentPosition(prHeading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.getByRole("list", { name: "Not checked" })).toBeDefined();
    expect(screen.getByText("auth, Confirmed: session lifetime (src/session.ts, new line 12)")).toBeDefined();
    expect(screen.getByText("Unrelated note")).toBeDefined();

    await user.click(button(/^2\. Then the lifetime/));
    expect(stopButtons().map((each) => each.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
    await user.click(button(/^2\. Then the lifetime/));
    await waitFor(() => expect(actions.at(-1)).toEqual({ action: "guide_shown", stopId: "g2" }));
    await idle();
    const marks = within(screen.getByRole("group", { name: "Marks for src/session.ts, line 12" }));
    await user.click(marks.getByRole("button", { name: "skip" }));
    expect(actions.at(-1)).toEqual({ action: "mark", part: session.part, mark: "skip" });
    await idle();
    await user.click(button(/^2\. Then the lifetime/));
    expect(actions).toHaveLength(4);

    await user.click(radio("Order from the rules"));
    expect(stopNames()).toEqual(RULE_STOPS);
  });

  it("shows the open card and the area question at their hunk in the model order", async () => {
    const card = { ...compareCard, part: use.part, path: use.part.path };
    const area = { ...areaQuestion, part: use.part };
    const { user } = await open(withCards({ open: card, area }, guided));
    const panel = screen.getByRole("region", { name: card.title });
    expect(within(panel).getByText("src/login.ts, #3, commit abcdef0")).toBeDefined();
    expect(screen.getByRole("region", { name: "auth: what is this part for?" })).toBeDefined();
    expect(screen.getByText("Card below the hunk.")).toBeDefined();
    await user.keyboard("jj");
    await idle();
    expect(screen.queryByRole("region", { name: "auth: what is this part for?" })).toBeNull();
    expect(screen.queryByText("Card below the hunk.")).toBeNull();
    await user.click(button(/Start at the callers/));
    expect(screen.queryByRole("region", { name: card.title })).toBeNull();
  });

  it("keeps typed and unsaved words in both reading orders", async () => {
    const card = { ...compareCard, part: use.part, path: use.part.path };
    const area = { ...areaQuestion, part: session.part };
    const { user } = await open(withCards({ open: card, area }, guided));
    const field = (name: string) => screen.getByRole<HTMLTextAreaElement>("textbox", { name });
    await user.type(field(card.question), "both end early");
    await user.click(button(/^2\. Then the lifetime/));
    await user.click(screen.getByLabelText("Diff of src/session.ts"));
    await user.type(field("Your answer"), "sign in");
    await user.click(radio("Order from the rules"));
    await idle();
    expect(field("Your answer").value).toBe("sign in");
    await user.click(stopButtons()[2]!);
    await idle();
    expect(field(card.question).value).toBe("both end early");
    await user.click(radio("Order from the model"));
    expect(field(card.question).value).toBe("both end early");
    await user.click(screen.getByLabelText("Diff of src/session.ts"));
    expect(field("Your answer").value).toBe("sign in");
  });

  it("jumps to the next open hunk in the model order and records its stop as shown", async () => {
    const { actions, user } = await open(guided);
    await user.click(radio("Order from the model"));
    await waitFor(() => expect(actions.at(-1)).toEqual({ action: "guide_shown", stopId: "g1" }));
    await user.click(screen.getByRole("link", { name: "Next unmarked" }));
    expect(document.activeElement?.contains(screen.getByLabelText("Diff of src/util.ts"))).toBe(true);
    await user.click(screen.getByRole("link", { name: "Next unmarked" }));
    expect(document.activeElement?.contains(screen.getByLabelText("Diff of src/session.ts"))).toBe(true);
    await waitFor(() => expect(actions.at(-1)).toEqual({ action: "guide_shown", stopId: "g2" }));
  });

  it("names the pull request of a file when a stop holds several", async () => {
    const { user } = await open(guided);
    await user.click(radio("Order from the model"));
    await user.click(button(/^2\. Then the lifetime/));
    expect(screen.getAllByRole("heading", { level: 4 }).map((each) => each.textContent)).toEqual([
      "#8 src/use.ts",
      "#7 src/util.ts",
      "src/session.ts",
    ]);
  });

  it("draws the divider of a model stop above its title, not between its title and its reason", async () => {
    const { user } = await open(guided);
    await user.click(radio("Order from the model"));
    await user.click(button(/^2\. Then the lifetime/));
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent =
      readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8") +
      "\n" +
      readFileSync(resolve(import.meta.dirname, "unit.css"), "utf8");
    const divided = (element: Element) => getComputedStyle(element).borderTopStyle === "solid";
    for (const [index, reason] of ["They show what the keys are for", "Sessions end sooner"].entries()) {
      const stop = stopButtons()[index]!.closest(".guide-stop")!;
      expect(divided(stop)).toBe(true);
      expect(divided(within(section()).getByText(reason).closest(".guide-text")!)).toBe(false);
    }
    style.remove();
  });

  it("keeps two equal hunks of two pull requests apart", async () => {
    const [bottom, top] = stackView.layers;
    if (!bottom || !top) throw new Error("two layers are expected");
    const hunkOf = (pr: number): HunkView => ({ ...session, threads: [], part: { ...session.part, pr } });
    const first = hunkOf(7);
    const second = hunkOf(8);
    const layers = [
      { ...bottom, stops: [{ id: "auth", title: "auth", hunks: [first] }] },
      { ...top, stops: [{ id: "auth", title: "auth", hunks: [second] }] },
    ];
    const both: OpenGuide = {
      ...guide,
      stops: [{ id: "g1", kind: "core", look: null, title: "Both", reason: "r", cite: cite(first.part, "+x"), hunks: [first.part, second.part] }],
    };
    const view: UnitView = { ...stackView, layers, guide: both };
    const marked: UnitView = {
      ...view,
      layers: [layers[0]!, { ...top, stops: [{ id: "auth", title: "auth", hunks: [{ ...second, status: "gap" }] }] }],
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { actions, user } = await open(view, async (action) => (action.action === "mark" ? marked : view));
    await user.click(radio("Order from the model"));
    await idle();
    const groups = () => screen.getAllByRole("group", { name: /^src\/session\.ts, line 12,/ });
    expect(groups()).toHaveLength(2);
    await user.click(groups()[1]!);
    await user.click(screen.getByRole("button", { name: "I have a gap" }));
    expect(actions.at(-1)).toEqual({ action: "mark", part: second.part, mark: "gap" });
    await idle();
    expect(groups().map((each) => each.getAttribute("aria-label"))).toEqual([
      "src/session.ts, line 12, no mark",
      "src/session.ts, line 12, I have a gap",
    ]);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("shows a guide that comes with an answer of prg, and fills no field with it", async () => {
    let current: UnitView = stackView;
    const { user } = await open(stackView, async (action) => {
      if (action.action === "mark") current = guided;
      return current;
    });
    await user.click(screen.getAllByRole("button", { name: "skip" })[0]!);
    expect(await within(section()).findByText(guide.question)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Change the depth" }));
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Reason" }).value).toBe("");
    for (const form of ["Change the depth", "End this unit"]) {
      const radios = within(screen.getByRole("form", { name: form })).getAllByRole<HTMLInputElement>("radio");
      expect(radios.some((each) => each.checked)).toBe(false);
    }
  });

  it("goes back to the rule order when the guide is no longer open, and to the guide when it is open again", async () => {
    const outdated: UnitView = { ...stackView, guide: { state: "outdated" } };
    let current = guided;
    let answer = guided;
    const { user } = await open(guided, async (action) => {
      if (action.action === "mark") current = answer;
      return current;
    });
    await user.click(radio("Order from the model"));
    await user.click(button(/^2\. Then the lifetime/));
    await idle();
    answer = outdated;
    await user.click(screen.getByRole("button", { name: "skip" }));
    await idle();
    expect(screen.queryByRole("radiogroup", { name: "Reading order" })).toBeNull();
    expect(stopNames()).toEqual(RULE_STOPS);
    answer = guided;
    await user.click(screen.getAllByRole("button", { name: "skip" })[0]!);
    await idle();
    expect(radio("Order from the model").checked).toBe(true);
    expect(stopNames()).toEqual(MODEL_STOPS);
  });

  it("shows every guide text as text, with bidirectional controls as escapes", async () => {
    const evil = (name: string) => `${name} <img src=x onerror=alert(1)>\u202E`;
    const shown = (name: string) => `${name} <img src=x onerror=alert(1)>\\u202E`;
    const at = (name: string): CiteView => ({
      ...cite(session.part, evil(`${name} line`)),
      path: evil(`${name} path`),
    });
    const hostile: OpenGuide = {
      state: "open",
      summary: evil("summary"),
      concepts: [
        {
          id: "c1",
          name: evil("concept"),
          explains: evil("explains"),
          here: { text: evil("here"), cite: at("concept") },
          question: evil("concept question"),
          points: [evil("point")],
          stopId: "g1",
        },
      ],
      stops: [
        {
          id: "g1",
          kind: "core",
          title: evil("title"),
          reason: evil("reason"),
          look: evil("look"),
          cite: at("stop"),
          hunks: [session.part],
        },
      ],
      context: [{ text: evil("context"), cite: at("context") }],
      question: evil("question"),
      raised: { depth: "Critical", reason: evil("raise"), cite: at("raise") },
    };
    const { user } = await open({ ...stackView, guide: hostile });
    await user.click(button(/^Show the answer/));
    const text = section().textContent;
    const modelTexts = ["summary", "title", "reason", "look", "context", "question", "raise"];
    const conceptTexts = ["concept", "explains", "here", "concept question", "point"];
    for (const name of [...modelTexts, ...conceptTexts]) expect(text).toContain(shown(name));
    for (const name of ["stop", "context", "raise", "concept"]) {
      const [title] = within(section())
        .getAllByTitle((each) => each.startsWith(`#7 ${name} path`))
        .map((each) => each.title);
      expect(title).toBe(`#7 ${shown(`${name} path`)}, new line 12`);
    }
    expect(document.body.innerHTML).not.toContain("\u202E");
    expect(document.querySelector("img")).toBeNull();
  });

  it("can choose the order and open a model stop with the keyboard alone", async () => {
    const { actions, user } = await open(guided);
    const tabTo = async (element: HTMLElement) => {
      for (let step = 0; step < 100 && document.activeElement !== element; step++) await user.tab();
      expect(document.activeElement).toBe(element);
    };
    expect(within(order()).getAllByRole("radio")).toHaveLength(2);
    await tabTo(radio("Order from the model"));
    await user.keyboard("{ArrowDown}");
    expect(radio("Order from the rules").checked).toBe(true);
    expect(stopNames()).toEqual(RULE_STOPS);
    await user.keyboard("{ArrowUp}");
    expect(radio("Order from the model").checked).toBe(true);
    expect(button(/^1\. Start at the callers/).getAttribute("aria-expanded")).toBe("true");
    await tabTo(button(/^2\. Then the lifetime/));
    for (const expanded of ["true", "false", "true"]) {
      await user.keyboard("{Enter}");
      expect(button(/^2\. Then the lifetime/).getAttribute("aria-expanded")).toBe(expanded);
    }
    await waitFor(() =>
      expect(actions.filter((each) => each.action === "guide_shown" && each.stopId === "g2")).toHaveLength(1),
    );
  });
});
