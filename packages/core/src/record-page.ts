import { END_STATE_LABELS } from "./labels.js";
import type { RecordEvent } from "./record.js";
import { plainLine } from "./text.js";

type PartEvent = Extract<RecordEvent, { contentHash: string }>;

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

function when({ at, commit }: RecordEvent): string {
  return `on ${at.slice(0, 10)} at commit ${escaped(commit)}`;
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

function partLine(events: readonly [PartEvent, ...PartEvent[]]): string {
  const marked = events.filter((event) => markWord(event) !== null);
  const latest = marked.at(-1) ?? events.at(-1) ?? events[0];
  const { pr, path, range } = latest;
  const history = marked.length
    ? marked
        .map((event) => `${markWord(event)} ${when(event)}`)
        .filter((entry, index, all) => entry !== all[index - 1])
        .join("; ")
    : `shown, no mark ${when(latest)}`;
  const end = range.start + Math.max(range.count - 1, 0);
  return `- #${pr} ${codeSpan(path)} lines ${range.start}-${end}: ${history}`;
}

function unitLine(event: Exclude<RecordEvent, PartEvent>): string {
  switch (event.type) {
    case "unit_opened":
      return `- Opened ${when(event)}`;
    case "depth_overridden":
      return `- Depth set to ${event.depth} ${when(event)}. Reason: ${escaped(event.reason)}`;
    case "unit_closed":
      return `- Closed ${when(event)}: ${END_STATE_LABELS[event.endState]}`;
  }
}

export function renderRecordPage(events: readonly RecordEvent[]): string {
  const history: string[] = [];
  const parts = new Map<string, [PartEvent, ...PartEvent[]]>();
  for (const event of events) {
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
  ].join("\n");
}
