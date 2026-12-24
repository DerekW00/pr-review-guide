import { showBidi, type CiteView, type LineRange } from "@prg/core";
import { diffLines, type DiffLine } from "./diff-lines.js";

export type CitedLine = Pick<CiteView, "side" | "line">;

function isCited({ oldNumber, newNumber }: DiffLine, cited: CitedLine | null): boolean {
  return cited !== null && (cited.side === "old" ? oldNumber : newNumber) === cited.line;
}

interface DiffTextProps {
  readonly path: string;
  readonly text: string;
  readonly oldRange?: LineRange;
  readonly newRange?: LineRange;
  readonly wrap?: boolean;
  readonly cited?: CitedLine | null;
}

export function DiffText({ path, text, oldRange, newRange, wrap = false, cited = null }: DiffTextProps) {
  const ranges =
    oldRange || newRange ? { ...(oldRange ? { oldRange } : {}), ...(newRange ? { newRange } : {}) } : undefined;
  const lines = diffLines(text, ranges);
  const numbered = lines.some((line) => line.oldNumber !== null || line.newNumber !== null);
  return (
    <pre className={wrap ? "diff diff-wrap" : "diff"} tabIndex={0} aria-label={showBidi(`Diff of ${path}`)}>
      {lines.map((line, index) => (
        <span key={index} className={isCited(line, cited) ? `${line.kind} is-cited` : line.kind}>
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
