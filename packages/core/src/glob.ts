const PART_TOKEN = /\*\*\/|\*\*|\*|\?|[.+^$()|[\]\\{}]/g;

function partToRegExp(part: string): string {
  return part.replace(PART_TOKEN, (token) => {
    if (token === "**/") return "(?:.*/)?";
    if (token === "**") return ".*";
    if (token === "*") return "[^/]*";
    if (token === "?") return "[^/]";
    return `\\${token}`;
  });
}

export function globToRegExp(glob: string): RegExp {
  let source = "";
  let i = 0;
  while (i < glob.length) {
    const open = glob.indexOf("{", i);
    const close = glob.indexOf("}", i);
    if (close !== -1 && (open === -1 || close < open)) {
      throw new Error(`Invalid glob "${glob}": unmatched "}"`);
    }
    if (open === -1) {
      source += partToRegExp(glob.slice(i));
      break;
    }
    const end = glob.indexOf("}", open + 1);
    if (end === -1) {
      throw new Error(`Invalid glob "${glob}": unmatched "{"`);
    }
    const inner = glob.slice(open + 1, end);
    if (inner.includes("{")) {
      throw new Error(`Invalid glob "${glob}": nested "{"`);
    }
    source += partToRegExp(glob.slice(i, open));
    source += `(?:${inner.split(",").map(partToRegExp).join("|")})`;
    i = end + 1;
  }
  return new RegExp(`^${source}$`);
}
