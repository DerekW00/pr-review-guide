import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CardAction, OpenCardView, UnitView } from "@prg/core";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { CardPanel } from "./card-panel.js";
import { DraftsProvider } from "./drafts.js";
import {
  areaQuestion,
  cardText,
  closedCard,
  compareCard,
  glanceCard,
  linkView,
  withCards,
} from "./cards.fixtures.js";
import { UnitScreen } from "./unit-screen.js";
import { stackView, unitView } from "./views.fixtures.js";

const TITLE = glanceCard.title;
const CARD = glanceCard.card;
const DRAFT = "Draft: not yet read and approved by you";
const COUNTS = "If you open the card before you answer, this meeting does not count.";
const COUNTS_UNASKED = "If you open the card before you save the points, this meeting does not count.";

async function open(view: UnitView, take: (action: CardAction) => Promise<UnitView> = async () => view) {
  const sent: CardAction[] = [];
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => view,
    act: async () => view,
    cardAct: (_id, action) => {
      sent.push(action);
      return take(action);
    },
    time: async () => null,
    readingTime: async () => {},
    recordPage: async () => "",
  };
  render(
    <DraftsProvider>
      <UnitScreen id="octo/widgets#7" api={api} />
    </DraftsProvider>,
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );
  return { sent, user: userEvent.setup() };
}

const panel = () => within(screen.getByRole("region", { name: TITLE }));
const button = (name: string) => panel().getByRole<HTMLButtonElement>("button", { name });
const noButton = (name: string) => panel().queryByRole("button", { name });
const field = (name: string) => screen.getByRole<HTMLInputElement | HTMLTextAreaElement>("textbox", { name });
const AREA = "auth: what is this part for?";
const boxes = () => screen.queryAllByRole<HTMLInputElement>("checkbox");
const pageText = () => document.body.textContent ?? "";
const idle = () => waitFor(() => expect(button("Card does not apply here").getAttribute("aria-disabled")).toBeNull());

async function tabTo(user: ReturnType<typeof userEvent.setup>, element: HTMLElement) {
  for (let step = 0; step < 100 && document.activeElement !== element; step++) await user.tab();
  expect(document.activeElement).toBe(element);
}

function noVerdict() {
  expect(pageText()).not.toMatch(/learned|LGTM|\d\s*%/i);
}

describe("card panel, every meeting", () => {
  it.each([glanceCard, compareCard, closedCard])("shows cause, line and reason at meeting $meeting", async (card) => {
    await open(withCards({ open: card }));
    expect(panel().getByRole("heading", { name: TITLE })).toBeDefined();
    expect(panel().getByText(card.cause)).toBeDefined();
    expect(panel().getByText("} catch {").tagName).toBe("CODE");
    expect(panel().getByText(card.reason)).toBeDefined();
    expect(panel().getByRole("status").textContent).toBe("");
    expect(panel().queryByText(DRAFT)).toBeNull();
    expect(button("Card does not apply here")).toBeDefined();
    noVerdict();
  });

  it("shows the draft label, the slot text, the outcome and no code element without a matched line", async () => {
    const noQuestion = "No written question here: today's 2 are used.";
    const outcome = "Skip recorded.";
    await open(withCards({ open: { ...glanceCard, draft: true, text: "", noQuestion, outcome } }));
    expect(panel().getByText(DRAFT)).toBeDefined();
    expect(panel().getByText(noQuestion)).toBeDefined();
    expect(panel().getByRole("status").textContent).toBe(outcome);
    expect(screen.getByRole("region", { name: TITLE }).querySelector("code")).toBeNull();
  });

  it("sends not applicable with one click", async () => {
    const { sent, user } = await open(withCards({ open: glanceCard }));
    await user.click(button("Card does not apply here"));
    expect(sent).toEqual([{ action: "card_not_applicable", card: CARD }]);
  });

  it("appears in the companion for its hunk when closed, and below its hunk when opened", async () => {
    const card: OpenCardView = {
      ...glanceCard,
      part: { ...glanceCard.part, path: "src/util.ts", contentHash: "2222222222222222" as OpenCardView["part"]["contentHash"] },
    };
    const { user } = await open(withCards({ open: card }, stackView), async (action) =>
      action.action === "open_card" ? withCards({ open: { ...card, full: cardText } }, stackView) : withCards({ open: card }, stackView),
    );
    expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
    const [rest] = screen.getAllByRole("button", { name: "Not placed by a rule (1 hunk, 1 with no mark)" });
    if (!rest) throw new Error("a closed stop is expected");
    await user.click(rest);
    const closedRegion = screen.getByRole("region", { name: TITLE });
    expect(screen.getAllByRole("region", { name: TITLE })).toHaveLength(1);
    const companion = screen.getByRole("complementary", { name: "Current hunk companion" });
    expect(companion.contains(closedRegion)).toBe(true);
    await user.click(within(closedRegion).getByRole("button", { name: "Open the card" }));
    const openedRegion = await screen.findByRole("region", { name: TITLE });
    expect(rest.closest("section")?.contains(openedRegion)).toBe(true);
    const hunk = screen.getByRole("heading", { level: 4, name: "src/util.ts" });
    expect(hunk.compareDocumentPosition(openedRegion) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("puts title, glance and buttons before the reasons, the slot text and the draft label", async () => {
    const noQuestion = "No written question here: today's 2 are used.";
    await open(withCards({ open: { ...glanceCard, draft: true, noQuestion } }));
    const text = screen.getByRole("region", { name: TITLE }).textContent ?? "";
    const order = [
      TITLE,
      glanceCard.glance,
      "Open the card",
      "Card does not apply here",
      glanceCard.cause,
      glanceCard.text,
      glanceCard.reason,
      noQuestion,
      DRAFT,
    ].map((each) => text.indexOf(each));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("follows the area question when both belong to one hunk, with the hunk first", async () => {
    await open(withCards({ open: glanceCard, area: areaQuestion }));
    const diff = screen.getByLabelText("Diff of src/session.ts");
    const area = screen.getByRole("region", { name: AREA });
    const card = screen.getByRole("region", { name: TITLE });
    expect(diff.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(area.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("keeps ticked points while its stop is closed", async () => {
    const answered: OpenCardView = { ...compareCard, state: "answered", points: cardText.points };
    const { user } = await open(withCards({ open: answered }));
    await user.click(panel().getByRole("checkbox", { name: "what the caller receives" }));
    const stop = screen.getByRole("button", { name: "Not placed (1 hunk, 1 with no mark)" });
    await user.click(stop);
    await user.click(stop);
    expect(boxes().map((box) => box.checked)).toEqual([true, false, false]);
  });

  it("keeps typed words while its stop is closed", async () => {
    const { user } = await open(withCards({ open: compareCard }));
    await user.type(field(compareCard.question), "half an answer");
    const stop = screen.getByRole("button", { name: "Not placed (1 hunk, 1 with no mark)" });
    await user.click(stop);
    expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
    await user.click(stop);
    expect(field(compareCard.question).value).toBe("half an answer");
  });
});

describe("meeting 1", () => {
  it("shows the glance, a guess field and the button that opens the card, and no skip", async () => {
    const { sent, user } = await open(withCards({ open: glanceCard }));
    expect(panel().getByText(glanceCard.glance)).toBeDefined();
    expect(noButton("Skip")).toBeNull();
    expect(button("Save and open the card").disabled).toBe(true);
    await user.click(button("Open the card"));
    expect(sent).toEqual([{ action: "open_card", card: CARD }]);
    await idle();
    await user.type(field("Your guess (optional)"), "nobody");
    await user.click(button("Save and open the card"));
    expect(sent.at(-1)).toEqual({ action: "guess", card: CARD, words: "nobody" });
    await waitFor(() => expect(field("Your guess (optional)").value).toBe(""));
  });

  it("has no guess field without a free slot", async () => {
    await open(withCards({ open: { ...glanceCard, guess: false } }));
    expect(screen.queryByRole("textbox", { name: "Your guess (optional)" })).toBeNull();
    expect(button("Open the card")).toBeDefined();
  });

  it("works with the keyboard alone", async () => {
    const { sent, user } = await open(withCards({ open: glanceCard }));
    await tabTo(user, field("Your guess (optional)"));
    await user.keyboard("nobody{Enter}");
    await idle();
    await tabTo(user, button("Open the card"));
    await user.keyboard(" ");
    await idle();
    await tabTo(user, button("Card does not apply here"));
    await user.keyboard("{Enter}");
    expect(sent.map((each) => each.action)).toEqual(["guess", "open_card", "card_not_applicable"]);
  });

  it("shows the full card once it was opened, as headings, lists, code and safe links", async () => {
    await open(withCards({ open: { ...glanceCard, guess: false, full: cardText } }));
    for (const heading of ["Problem and solution", "Does not apply when", "Check in this diff"]) {
      expect(panel().getByRole("heading", { name: heading })).toBeDefined();
    }
    expect(panel().getByText(cardText.apply)).toBeDefined();
    expect(panel().getByText("save()").tagName).toBe("CODE");
    expect(panel().getByText("catch (error) {}").closest("pre")).not.toBeNull();
    expect(panel().getByText("a cache miss").closest("ul")).not.toBeNull();
    expect(panel().getByText("what the caller gets").closest("ol")).not.toBeNull();
    for (const point of cardText.points) expect(panel().getByText(point.text).tagName).toBe("LI");
    const source = panel().getByRole("link", { name: "Simple testing, OSDI 2014" });
    expect([source.getAttribute("href"), source.getAttribute("target"), source.getAttribute("rel")]).toEqual([
      "https://example.org/yuan",
      "_blank",
      "noreferrer",
    ]);
    expect(noButton("Open the card")).toBeNull();
    expect(boxes()).toEqual([]);
  });
});

describe("the saved words", () => {
  const words = "both drop\nthe error <b>";
  const saved = () => panel().getByText((_, element) => element?.textContent === words);

  it("stand as a guess above the points of the opened card at meeting 1", async () => {
    await open(withCards({ open: { ...glanceCard, guess: false, full: cardText, words } }));
    expect(panel().getByText("Your guess")).toBeDefined();
    const point = panel().getByText("what the caller receives");
    expect(saved().compareDocumentPosition(point) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it.each([compareCard, closedCard])("stand above the points to tick at meeting $meeting", async (card) => {
    await open(withCards({ open: { ...card, state: "answered", points: cardText.points, words } }));
    expect(panel().getByText("Your answer")).toBeDefined();
    const points = panel().getByRole("group", { name: "Which points did your answer cover?" });
    expect(saved().compareDocumentPosition(points) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it.each([compareCard, closedCard])("stay once the points are saved at meeting $meeting", async (card) => {
    const full = cardText;
    await open(withCards({ open: { ...card, state: "marked", points: cardText.points, words, full } }));
    const point = panel().getByText("what the caller receives");
    expect(saved().compareDocumentPosition(point) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("have no label without words", async () => {
    await open(withCards({ open: { ...compareCard, state: "skipped" }, area: { ...areaQuestion, state: "skipped" } }));
    expect(screen.queryByText("Your answer")).toBeNull();
    expect(screen.queryByText("Your guess")).toBeNull();
  });
});

describe("meetings 2 and 3", () => {
  it("shows only the earlier change inside a unit, not the current hunk a second time", async () => {
    await open(withCards({ open: compareCard }));
    const figures = panel().getAllByRole("figure");
    expect(figures).toHaveLength(1);
    expect(figures[0]?.querySelector("figcaption")?.textContent).toBe("src/login.ts, #3, commit abcdef0");
    expect(figures[0]?.textContent).toContain("+earlier line");
    expect(panel().queryByText(/src\/session\.ts, #7/)).toBeNull();
  });

  it.each([
    [{ state: "missing", reason: "commit_gone" }, "The earlier change is no longer available from GitHub."],
    [
      { state: "missing", reason: "other_folder" },
      "The earlier change is in another record folder, so it is not shown here.",
    ],
  ] as const)("says why there is no earlier change: %o", async (earlier, message) => {
    await open(withCards({ open: { ...compareCard, view: "closed", question: cardText.apply, earlier } }));
    expect(panel().getByText(message)).toBeDefined();
    expect(panel().queryByRole("figure")).toBeNull();
    expect(field(cardText.apply)).toBeDefined();
  });

  it("has no field and no points when the earlier change could not be read", async () => {
    const points = cardText.points;
    await open(withCards({ open: { ...compareCard, asks: false, points, earlier: { state: "unread" } } }));
    expect(panel().getByText("The earlier change could not be read now. Reload the page to try again.")).toBeDefined();
    expect(panel().queryByRole("textbox")).toBeNull();
    expect(boxes()).toEqual([]);
    expect(noButton("Show the points")).toBeNull();
    expect(noButton("Skip")).toBeNull();
    expect(panel().getByText("If you open the card before you save the points, this meeting does not count.")).toBeDefined();
    expect(button("Open the card")).toBeDefined();
  });

  it.each([compareCard, closedCard])("asks for an answer and shows no point before it, meeting $meeting", async (card) => {
    const { sent, user } = await open(withCards({ open: card }));
    for (const point of cardText.points) expect(pageText()).not.toContain(point.text);
    expect(boxes()).toEqual([]);
    expect(panel().getByText(COUNTS)).toBeDefined();
    expect(button("Save the answer").disabled).toBe(true);
    await user.type(field(card.question), "both drop{Enter}the error");
    await user.click(button("Save the answer"));
    expect(sent).toEqual([{ action: "answer_card", card: CARD, words: "both drop\nthe error" }]);
    await idle();
    await user.click(button("Skip the question"));
    await idle();
    await user.click(button("Open the card"));
    expect(sent.slice(1)).toEqual([
      { action: "skip_card", card: CARD },
      { action: "open_card", card: CARD },
    ]);
  });

  it("gives one unticked box for each point after the answer and sends the ticked ones", async () => {
    const answered: OpenCardView = { ...compareCard, state: "answered", points: cardText.points };
    const { sent, user } = await open(withCards({ open: answered }));
    expect(panel().queryByRole("textbox")).toBeNull();
    expect(panel().queryByText(COUNTS)).toBeNull();
    expect(panel().getByRole("group", { name: "Which points did your answer cover?" })).toBeDefined();
    expect(boxes().map((box) => [box.closest("label")?.textContent, box.checked])).toEqual(
      cardText.points.map((point) => [point.text, false]),
    );
    await user.click(panel().getByRole("checkbox", { name: "what the caller receives" }));
    await user.click(panel().getByRole("checkbox", { name: "the signal a person gets" }));
    await user.click(button("Save the points"));
    expect(sent).toEqual([{ action: "self_mark", card: CARD, ticked: ["a", "c"] }]);
    await waitFor(() => expect(boxes().every((box) => !box.checked)).toBe(true));
  });

  it("shows the outcome and no boxes once marked", async () => {
    const outcome = "Meeting 2 of 3 recorded. Returns after 2026-12-31.";
    await open(withCards({ open: { ...compareCard, state: "marked", points: cardText.points, outcome } }));
    expect(panel().getByRole("status").textContent).toBe(outcome);
    expect(boxes()).toEqual([]);
    expect(panel().queryByRole("textbox")).toBeNull();
    expect(noButton("Skip")).toBeNull();
  });

  it("has no answer field or boxes once skipped", async () => {
    await open(withCards({ open: { ...closedCard, state: "skipped", outcome: "Skip recorded." } }));
    expect(panel().queryByRole("textbox")).toBeNull();
    expect(boxes()).toEqual([]);
    expect(noButton("Skip")).toBeNull();
  });

  it("shows the points after one click and no request when no answer is asked", async () => {
    const card: OpenCardView = { ...closedCard, asks: false, points: cardText.points };
    const { sent, user } = await open(withCards({ open: card }));
    expect(panel().queryByRole("textbox")).toBeNull();
    expect(panel().getByText(cardText.apply)).toBeDefined();
    expect(panel().getByText(COUNTS_UNASKED)).toBeDefined();
    for (const point of cardText.points) expect(pageText()).not.toContain(point.text);
    await user.click(button("Show the points"));
    expect(sent).toEqual([]);
    expect(panel().getByRole("group", { name: "Which points did you think of?" })).toBeDefined();
    await user.click(button("Save the points"));
    await idle();
    await user.click(button("Skip the question"));
    expect(sent).toEqual([
      { action: "self_mark", card: CARD, ticked: [] },
      { action: "skip_card", card: CARD },
    ]);
  });

  it("works with the keyboard alone", async () => {
    let view = withCards({ open: compareCard });
    const answered = withCards({ open: { ...compareCard, state: "answered", points: cardText.points } });
    const { sent, user } = await open(view, async (action) => {
      if (action.action === "answer_card") view = answered;
      return view;
    });
    await tabTo(user, field(compareCard.question));
    await user.keyboard("the error");
    await tabTo(user, button("Skip the question"));
    await user.keyboard("{Enter}");
    expect(sent).toEqual([]);
    await tabTo(user, button("Skip and discard"));
    await user.keyboard("{Enter}");
    await idle();
    expect(field(compareCard.question).value).toBe("");
    await tabTo(user, field(compareCard.question));
    await user.keyboard("the error");
    await tabTo(user, button("Save the answer"));
    await user.keyboard(" ");
    await idle();
    await tabTo(user, panel().getByRole("checkbox", { name: "whether it differs from success" }));
    await user.keyboard(" ");
    await tabTo(user, button("Save the points"));
    await user.keyboard("{Enter}");
    expect(sent).toEqual([
      { action: "skip_card", card: CARD },
      { action: "answer_card", card: CARD, words: "the error" },
      { action: "self_mark", card: CARD, ticked: ["b"] },
    ]);
  });
});

describe("area question", () => {
  const region = () => within(screen.getByRole("region", { name: AREA }));

  it("takes an answer or a skip", async () => {
    const { sent, user } = await open(withCards({ area: areaQuestion }));
    expect(region().getByRole("heading", { name: AREA })).toBeDefined();
    expect(pageText().match(/what is this part for/gi)).toHaveLength(1);
    const save = region().getByRole<HTMLButtonElement>("button", { name: "Save the answer" });
    expect(save.disabled).toBe(true);
    await user.type(field("Your answer"), "sign in{Enter}and out");
    expect(field("Your answer").tagName).toBe("TEXTAREA");
    await user.click(save);
    expect(sent).toEqual([{ action: "answer_area", area: "auth", words: "sign in\nand out" }]);
    await waitFor(() => expect(field("Your answer").value).toBe(""));
    await user.click(region().getByRole("button", { name: "Skip the question" }));
    expect(sent.at(-1)).toEqual({ action: "skip_area", area: "auth" });
  });

  it.each([
    ["answered", "Answer recorded."],
    ["skipped", "Skip recorded."],
  ] as const)("says it was %s and asks no more", async (state, message) => {
    const words = state === "answered" ? "sign in and out" : null;
    await open(withCards({ area: { ...areaQuestion, state, words } }));
    expect(region().getByRole("status").textContent).toBe(message);
    expect(region().queryAllByText("Your answer")).toHaveLength(words === null ? 0 : 1);
    if (words !== null) expect(region().getByText(words)).toBeDefined();
    expect(region().queryByRole("textbox")).toBeNull();
    expect(region().queryByRole("button")).toBeNull();
    noVerdict();
  });
});

describe("card links", () => {
  const toggle = () => screen.getByRole("button", { name: "Other cards that match (2)" });
  const second = { ...linkView, card: "authz-which-rows", title: "Which rows?", draft: true, note: null };

  it("are closed at first, show their number and open one card at a time", async () => {
    const { sent, user } = await open(withCards({ links: [linkView, second] }));
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: linkView.title })).toBeNull();
    await user.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    const first = within(screen.getByRole("region", { name: linkView.title }));
    expect(first.getByText(linkView.cause)).toBeDefined();
    expect(first.getByText("Returns after 2026-12-24.")).toBeDefined();
    expect(first.queryByText(DRAFT)).toBeNull();
    expect(within(screen.getByRole("region", { name: "Which rows?" })).getByText(DRAFT)).toBeDefined();
    await user.click(first.getByRole("button", { name: "Open the card" }));
    expect(sent).toEqual([{ action: "open_card", card: linkView.card }]);
  });

  it("show the full card under an opened entry", async () => {
    const { user } = await open(withCards({ links: [{ ...linkView, full: cardText }, second] }));
    await user.click(toggle());
    const first = within(screen.getByRole("region", { name: linkView.title }));
    expect(first.getByRole("heading", { name: "Check in this diff" })).toBeDefined();
    expect(first.queryByRole("button", { name: "Open the card" })).toBeNull();
  });
});

describe("text from a repository or a card", () => {
  it("renders text as text", async () => {
    const tag = "<img src=x onerror=alert(1)>";
    const evil = `${tag}\u202E`;
    const full = {
      ...cardText,
      problem: [{ kind: "paragraph", content: [{ kind: "text", text: evil }] }] as const,
      sources: [{ title: evil, url: "https://example.org/a" }],
    };
    const earlier = { state: "shown", path: evil, pr: 3, commit: "abcdef0", text: `+${evil}` } as const;
    const card = { ...compareCard, text: evil, cause: evil, reason: `${evil} reason`, question: evil, earlier, full, words: `${evil} words` };
    const area = { ...areaQuestion, state: "answered", words: `${evil} area` } as const;
    const { user } = await open(withCards({ open: card, area, links: [{ ...linkView, title: evil }] }));
    await user.click(screen.getByRole("button", { name: "Other cards that match (1)" }));
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("\u202E");
    for (const own of ["words", "area"]) expect(screen.getByText(`${tag}\\u202E ${own}`)).toBeDefined();
    expect(pageText()).toContain(`+${tag}\\u202E`);
    expect(screen.getAllByText(`${tag}\\u202E`).length).toBeGreaterThan(3);
  });
});

describe("a card step", () => {
  it("keeps the typed words and shows the message when the server refuses it", async () => {
    const message = "This card cannot take that step now. Reload the page.";
    const { user } = await open(withCards({ open: compareCard }), () => Promise.reject(new Error(message)));
    await user.type(field(compareCard.question), "kept");
    await user.click(button("Save the answer"));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(field(compareCard.question).value).toBe("kept");
  });

  it("empties the field when the server takes it", async () => {
    const { user } = await open(withCards({ open: compareCard }));
    await user.type(field(compareCard.question), "taken");
    await user.click(button("Save the answer"));
    await waitFor(() => expect(field(compareCard.question).value).toBe(""));
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });
});

describe("a unit without cards", () => {
  it.each([unitView, withCards({})])("renders as before", async (view) => {
    await open(view);
    expect(screen.queryAllByRole("region").map((each) => each.querySelector("h2")?.textContent)).toEqual(["No guide"]);
    expect(screen.queryByRole("button", { name: /Other cards/ })).toBeNull();
  });
});

describe("the card on the study page while a request runs", () => {
  it("keeps its buttons in reach of the keyboard and takes no press", async () => {
    const onCard = vi.fn(async () => true);
    render(<CardPanel unitId="study" card={glanceCard} busy={true} saving={false} error={null} onDismissError={() => {}} onCard={onCard} />);
    for (const name of ["Open the card", "Card does not apply here"]) {
      const each = screen.getByRole<HTMLButtonElement>("button", { name });
      expect(each.disabled).toBe(false);
      expect(each.getAttribute("aria-disabled")).toBe("true");
      await userEvent.click(each);
    }
    expect(onCard).not.toHaveBeenCalled();
  });
});
