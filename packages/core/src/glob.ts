const GLOB_TOKEN = /\*\*\/|\*\*|\*|\?|\{[^}]*\}|[.+^$()|[\]\\{}]/g;

export function globToRegExp(glob: string): RegExp {
  const source = glob.replace(GLOB_TOKEN, (token) => {
    if (token === "**/") return "(?:.*/)?";
    if (token === "**") return ".*";
    if (token === "*") return "[^/]*";
    if (token === "?") return "[^/]";
    if (token.length > 1) {
      return `(?:${token.slice(1, -1).replaceAll(".", "\\.").replaceAll(",", "|")})`;
    }
    return `\\${token}`;
  });
  return new RegExp(`^${source}$`);
}
