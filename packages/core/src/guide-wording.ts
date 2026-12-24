type Rule = readonly [message: string, patterns: readonly RegExp[]];

const SAYS_WHY = "says why the author chose something";
const CHOSEN = /\b(was|were) chosen (because|so)\b/i;

const FLOORS: readonly Rule[] = [
  ["holds a verdict word", [/\bapprov\w*/i, /\blgtm\b/i, /\bsafe to merge\b/i]],
  ["holds a percentage", [/\d\s*%/, /\d\s*percent\b/i]],
];

const ABOUT_THE_CHANGE: readonly Rule[] = [
  ...FLOORS,
  [
    SAYS_WHY,
    [
      /\b(author|developer|committer)s?\b.{0,30}\b(wants?|wanted|chooses?|chose|decide[sd]?|intend(s|ed)?|prefer(s|red)?|meant|hoped|tried)\b/i,
      /\b(author|developer|committer)(['’]s|s['’])? (intent|intention|reason|reasoning|motivation|goal)\b/i,
      CHOSEN,
    ],
  ],
];

const ABOUT_THE_IDEA: readonly Rule[] = [
  ...FLOORS,
  [
    SAYS_WHY,
    [
      /\b(the|this) (author|developer|committer)s?\b.{0,30}\b(wants?|wanted|chooses?|chose|decide[sd]?|intend(s|ed)?|prefer(s|red)?|meant|hoped|tried)\b/i,
      /\b(the|this) (author|developer|committer)(['’]s|s['’])? (intent|intention|reason|reasoning|motivation|goal)\b/i,
      CHOSEN,
    ],
  ],
];

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ");
}

export function plainWords(text: string): string {
  return oneLine(text.replace(/[*_`~]/g, ""));
}

function broken(rules: readonly Rule[], text: string): string[] {
  const lines = [oneLine(text), plainWords(text)];
  return rules
    .filter(([, patterns]) => patterns.some((pattern) => lines.some((line) => pattern.test(line))))
    .map(([message]) => message);
}

export function wordingProblems(text: string): string[] {
  return broken(ABOUT_THE_CHANGE, text);
}

export function generalWordingProblems(text: string): string[] {
  return broken(ABOUT_THE_IDEA, text);
}
