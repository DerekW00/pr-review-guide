import { areaQuestionText } from "@prg/core";
import type { AskMoment } from "./workbench.js";

function openQuestion({ cards }: AskMoment): string | null {
  if (cards?.area?.state === "open") return areaQuestionText(cards.area.area);
  return cards?.open?.asks && cards.open.state === "open" ? cards.open.question : null;
}

export function placeNote(hunk: string): string {
  return `The owner asks this while reading hunk ${hunk}.`;
}

export function askNotes(moment: AskMoment): string[] {
  const question = openQuestion(moment);
  return question === null
    ? []
    : [`The tool has asked the owner this question, and they have not answered it yet: "${question}"`];
}
