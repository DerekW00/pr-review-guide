const TOKENS = /"(?:[^"\\]|\\.)*"|[{}[\]:]/g;

interface Level {
  readonly keys: Set<string>;
  current: string;
}

export function repeatedKeyIn(field: string, json: string): string | null {
  const levels: Level[] = [];
  let text = '""';
  for (const [token] of json.matchAll(TOKENS)) {
    if (token === "{" || token === "[") levels.push({ keys: new Set(), current: "" });
    else if (token === "}" || token === "]") levels.pop();
    else if (token !== ":") text = token;
    else {
      const level = levels.at(-1);
      if (!level) return null;
      const key = String(JSON.parse(text));
      if (level.keys.has(key) && (levels.length === 1 ? key : levels[0]?.current) === field) return key;
      level.keys.add(key);
      level.current = key;
    }
  }
  return null;
}
