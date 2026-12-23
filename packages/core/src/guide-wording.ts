const REFUSED: readonly (readonly [string, readonly RegExp[]])[] = [
  ["holds a verdict word", [/\bapprov\w*/i, /\blgtm\b/i, /\bsafe to merge\b/i]],
  ["holds a percentage", [/\d\s*%/, /\d\s*percent\b/i]],
  [
    "says why the author chose something",
    [
      /\b(author|developer|committer)s?\b.{0,30}\b(wants?|wanted|chooses?|chose|decide[sd]?|intend(s|ed)?|prefer(s|red)?|meant|hoped|tried)\b/i,
      /\b(author|developer|committer)(['’]s|s['’])? (intent|intention|reason|reasoning|motivation|goal)\b/i,
      /\b(was|were) chosen (because|to|for|so)\b/i,
    ],
  ],
];

export function wordingProblems(text: string): string[] {
  const line = text.replace(/\s+/g, " ");
  return REFUSED.filter(([, patterns]) => patterns.some((pattern) => pattern.test(line))).map(([message]) => message);
}
