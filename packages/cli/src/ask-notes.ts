import { areaQuestionText } from "@prg/core";
import type { AskMoment } from "./workbench.js";

const GATE_CLOSED =
  "The owner has not marked a part of this unit yet. Answer only about the code in the block. Give no overview of the whole change, and do not say in which order to read it.";

function openQuestion({ cards }: AskMoment): string | null {
  if (cards?.area?.state === "open") return areaQuestionText(cards.area.area);
  return cards?.open?.asks && cards.open.state === "open" ? cards.open.question : null;
}

export function askNotes(moment: AskMoment): string[] {
  const question = openQuestion(moment);
  return [
    ...(moment.gateOpen ? [] : [GATE_CLOSED]),
    ...(question === null
      ? []
      : [`The tool has asked the owner this question, and they have not answered it yet: "${question}"`]),
  ];
}
