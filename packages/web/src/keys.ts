export const KEYS = [
  { key: "j", label: "Next hunk" },
  { key: "k", label: "Previous hunk" },
  { key: "n", label: "Next unmarked" },
  { key: "1", label: "Mark: I can explain this" },
  { key: "2", label: "Mark: I have a gap" },
  { key: "3", label: "Mark: skip" },
  { key: "4", label: "Mark: not applicable" },
  { key: "u", label: "Take back the last mark" },
  { key: "f", label: "Fold or show the code" },
  { key: "F", label: "Fold or show all code of the section" },
  { key: "o", label: "Open or close the card" },
  { key: "a", label: "Ask about this hunk" },
  { key: "g", label: "Open on GitHub" },
  { key: "l", label: "Open the Linear review" },
  { key: "?", label: "Show keys" },
] as const;

export type KeyEntry = (typeof KEYS)[number];
export type KeyName = KeyEntry["key"];
