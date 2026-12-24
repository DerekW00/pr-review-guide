import type { CiteView, GuideView, HunkView, PartKey, UnitView } from "@prg/core";
import { stackView } from "./views.fixtures.js";

type OpenGuide = Extract<GuideView, { state: "open" }>;

function hunkOf(path: string): HunkView {
  const found = stackView.layers
    .flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks))
    .find((hunk) => hunk.part.path === path);
  if (!found) throw new Error(`no hunk of ${path}`);
  return found;
}

export const session = hunkOf("src/session.ts");
export const util = hunkOf("src/util.ts");
export const use = hunkOf("src/use.ts");

export function citeOf(part: PartKey, text: string, side: CiteView["side"] = "new", line = 12): CiteView {
  return { pr: part.pr, path: part.path, side, line, text };
}

export const guide: OpenGuide = {
  state: "open",
  summary: "Sessions now end after half the time. The callers read the new keys.",
  stops: [
    {
      id: "g1",
      title: "Rename in the helper",
      kind: "supporting",
      reason: "The helper gets the new name",
      look: "The old name is gone",
      cite: citeOf(util.part, "+new"),
      hunks: [util.part],
    },
    {
      id: "g2",
      title: "Start at the callers",
      kind: "core",
      reason: "They show what the keys are for",
      look: "Each caller passes the key",
      cite: citeOf(use.part, "+b"),
      hunks: [use.part],
    },
    {
      id: "g3",
      title: "Then the lifetime",
      kind: "core",
      reason: "Sessions end sooner",
      look: null,
      cite: citeOf(session.part, "-const ttl = 60;", "old"),
      hunks: [session.part],
    },
  ],
  concepts: [
    {
      id: "c1",
      name: "Absolute expiry",
      explains: "A session has a fixed end. It fails when a clock is wrong.",
      here: { text: "The constant sets that end.", cite: citeOf(session.part, "+const ttl = 30;") },
      question: "Who notices when the end moves?",
      points: ["Open sessions keep their old end", "New sessions get the short one"],
      stopId: "g3",
    },
  ],
  context: [
    { text: "The web app reads this value", cite: citeOf(session.part, "+const ttl = 30;") },
    { text: "Mobile clients may not", cite: null },
  ],
  question: "What happens to open sessions?",
  raised: null,
};

export const guidedView: UnitView = { ...stackView, guide };
