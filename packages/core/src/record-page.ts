import { END_STATE_LABELS } from "./labels.js";
import {
  isCardEvent,
  standingEvents,
  withdrawnMarks,
  type CardEvent,
  type QuestionAsked,
  type RecordEvent,
} from "./record.js";
import { plainLine } from "./text.js";

type PartEvent = Extract<Exclude<RecordEvent, CardEvent | QuestionAsked>, { contentHash: string }>;

function escaped(text: string): string {
  return plainLine(text).replace(/[\\`*_{}[\]()<>#+\-.!|~&]/g, "\\$&");
}

function codeSpan(text: string): string {
  const plain = plainLine(text);
  const runs = plain.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(0, ...runs.map((run) => run.length)) + 1);
  const pad = /^[` ]|[` ]$/.test(plain) ? " " : "";
  return `${fence}${pad}${plain}${pad}${fence}`;
}

function when(event: RecordEvent): string {
  const study = "session" in event && event.session !== undefined ? ", in a study session" : "";
  return `on ${event.at.slice(0, 10)} at commit ${escaped(event.commit)}${study}`;
}

function markWord(event: PartEvent): string | null {
  switch (event.type) {
    case "answered":
      return "explained";
    case "self_marked":
      return event.result;
    case "skipped":
      return "skipped";
    case "not_applicable":
      return "not applicable";
    default:
      return null;
  }
}

function linesText({ start, count }: PartEvent["range"]): string {
  return `lines ${start}-${start + Math.max(count - 1, 0)}`;
}

function partLine(events: readonly [PartEvent, ...PartEvent[]]): string {
  const standing = standingEvents(events);
  const marked = standing.filter((event) => markWord(event) !== null);
  const latest = marked.at(-1) ?? standing.at(-1) ?? events[0];
  const { pr, path, range } = latest;
  const history = marked.length
    ? marked
        .map((event) => `${markWord(event)} ${when(event)}`)
        .filter((entry, index, all) => entry !== all[index - 1])
    : [`shown, no mark ${when(latest)}`];
  const takenBack = [...withdrawnMarks(events)].map(
    ([mark, withdrawal]) => `mark "${markWord(mark)}" taken back ${when(withdrawal)}`,
  );
  return `- #${pr} ${codeSpan(path)} ${linesText(range)}: ${[...history, ...takenBack].join("; ")}`;
}

function questionLine(event: QuestionAsked): string {
  const { pr, path, range, scope, turn } = event;
  return `- Asked a model about #${pr} ${codeSpan(path)} ${linesText(range)} (scope ${scope}, turn ${turn}) ${when(event)}`;
}

function promptSubject(event: Extract<CardEvent, { prompt: "area" | "card" }>): string {
  return event.prompt === "area" ? `area ${codeSpan(event.area)}` : `card ${codeSpan(event.card)}, meeting ${event.meeting},`;
}

function ownerLines(words: string): string {
  return words
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim() !== "")
    .map(escaped)
    .join(" / ");
}

function cardLine(event: CardEvent): string {
  switch (event.type) {
    case "card_matched":
      return `- Matched card ${codeSpan(event.card)} by rule ${codeSpan(event.rule)} (${event.label}) ${when(event)}`;
    case "card_shown":
      return `- Showed card ${codeSpan(event.card)}, meeting ${event.meeting}, view ${event.view}, ${when(event)}`;
    case "card_guessed":
      return `- Guess on card ${codeSpan(event.card)} ${when(event)}: ${escaped(event.words)}`;
    case "prompt_offered":
      return `- Asked about ${promptSubject(event)} ${when(event)}`;
    case "prompt_answered":
      return `- Answer on ${promptSubject(event)} ${when(event)}: ${ownerLines(event.words)}`;
    case "prompt_skipped":
      return `- Skipped the question on ${promptSubject(event)} ${when(event)}`;
    case "card_self_marked": {
      const points = Object.entries(event.points)
        .map(([point, ticked]) => `${escaped(point)} ${ticked ? "yes" : "no"}`)
        .join(", ");
      return `- Self-marked card ${codeSpan(event.card)}, meeting ${event.meeting}, ${when(event)}: ${points}`;
    }
    case "card_not_applicable":
      return `- Marked card ${codeSpan(event.card)} not applicable for rule ${codeSpan(event.rule)} ${when(event)}`;
  }
}

function unitLine(event: Exclude<RecordEvent, PartEvent | CardEvent | QuestionAsked>): string {
  switch (event.type) {
    case "unit_opened":
      return `- Opened ${when(event)}`;
    case "depth_overridden":
      return `- Depth set to ${event.depth} ${when(event)}. Reason: ${escaped(event.reason)}`;
    case "unit_closed":
      return `- Closed ${when(event)}: ${END_STATE_LABELS[event.endState]}`;
  }
}

function cardSection(events: readonly CardEvent[]): string[] {
  if (events.every((event) => event.type === "card_matched")) return [];
  return ["## Cards", "", ...events.map(cardLine), ""];
}

function questionSection(events: readonly QuestionAsked[]): string[] {
  return events.length === 0 ? [] : ["## Questions", "", ...events.map(questionLine), ""];
}

export function renderRecordPage(events: readonly RecordEvent[]): string {
  const history: string[] = [];
  const parts = new Map<string, [PartEvent, ...PartEvent[]]>();
  const cards: CardEvent[] = [];
  const questions: QuestionAsked[] = [];
  for (const event of events) {
    if (isCardEvent(event)) {
      cards.push(event);
      continue;
    }
    if (event.type === "question_asked") {
      questions.push(event);
      continue;
    }
    if (!("contentHash" in event)) {
      history.push(unitLine(event));
      continue;
    }
    const key = JSON.stringify([event.pr, event.path, event.contentHash, event.occurrence]);
    const seen = parts.get(key);
    if (seen) seen.push(event);
    else parts.set(key, [event]);
  }
  const unit = events[0]?.unit;
  return [
    `# ${unit === undefined ? "Record" : codeSpan(unit)}`,
    "",
    "## Unit",
    "",
    ...history,
    "",
    "## Parts",
    "",
    ...[...parts.values()].map(partLine),
    "",
    ...questionSection(questions),
    ...cardSection(cards),
  ].join("\n");
}
