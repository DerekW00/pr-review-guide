import { showBidi } from "@prg/core";

const KINDS: Readonly<Record<string, string>> = { "+": "added", "-": "removed", "@": "header" };

export function DiffText({ path, text }: { path: string; text: string }) {
  return (
    <pre className="diff" tabIndex={0} aria-label={showBidi(`Diff of ${path}`)}>
      {text.split("\n").map((line, index) => (
        <span key={index} className={KINDS[line.charAt(0)]}>
          {showBidi(line)}
        </span>
      ))}
    </pre>
  );
}
