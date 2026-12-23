import { showBidi, type LineRange } from "@prg/core";
import { diffLines } from "./diff-lines.js";

interface DiffTextProps {
  readonly path: string;
  readonly text: string;
  readonly oldRange?: LineRange;
  readonly newRange?: LineRange;
  readonly wrap?: boolean;
}

export function DiffText({ path, text, oldRange, newRange, wrap = false }: DiffTextProps) {
  const ranges =
    oldRange || newRange ? { ...(oldRange ? { oldRange } : {}), ...(newRange ? { newRange } : {}) } : undefined;
  const lines = diffLines(text, ranges);
  const numbered = lines.some((line) => line.oldNumber !== null || line.newNumber !== null);
  return (
    <pre className={wrap ? "diff diff-wrap" : "diff"} tabIndex={0} aria-label={showBidi(`Diff of ${path}`)}>
      {lines.map((line, index) => (
        <span key={index} className={line.kind}>
          {numbered && (
            <span className="diff-gutter" aria-hidden="true">
              <span className="diff-num">{line.oldNumber ?? ""}</span>
              <span className="diff-num">{line.newNumber ?? ""}</span>
            </span>
          )}
          <span className="diff-code">{showBidi(line.text)}</span>
        </span>
      ))}
    </pre>
  );
}
