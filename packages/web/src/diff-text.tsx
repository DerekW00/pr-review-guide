import { memo, useMemo } from "react";
import { showBidi, type CiteView, type LineRange } from "@prg/core";
import { diffLines, type DiffLine } from "./diff-lines.js";
import { colorDiff, type CodeToken } from "./syntax-color.js";

export type CitedLine = Pick<CiteView, "side" | "line">;

function isCited({ oldNumber, newNumber }: DiffLine, cited: CitedLine | null): boolean {
  return cited !== null && (cited.side === "old" ? oldNumber : newNumber) === cited.line;
}

function CodeLine({ text, tokens }: { readonly text: string; readonly tokens: readonly CodeToken[] }) {
  const code = tokens.reduce((length, token) => length + token.text.length, 0);
  return (
    <>
      {showBidi(text.slice(0, text.length - code))}
      {tokens.map((token, index) =>
        token.color === null ? (
          showBidi(token.text)
        ) : (
          <span key={index} className={`code-${token.color}`}>
            {showBidi(token.text)}
          </span>
        ),
      )}
    </>
  );
}

interface DiffTextProps {
  readonly path: string;
  readonly text: string;
  readonly oldRange?: LineRange;
  readonly newRange?: LineRange;
  readonly wrap?: boolean;
  readonly cited?: CitedLine | null;
}

export const DiffText = memo(function DiffText({
  path,
  text,
  oldRange,
  newRange,
  wrap = false,
  cited = null,
}: DiffTextProps) {
  const ranges =
    oldRange || newRange ? { ...(oldRange ? { oldRange } : {}), ...(newRange ? { newRange } : {}) } : undefined;
  const lines = diffLines(text, ranges);
  const colored = useMemo(() => colorDiff(path, text), [path, text]);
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
          <span className="diff-code"><CodeLine text={line.text} tokens={colored.get(index) ?? []} /></span>
        </span>
      ))}
    </pre>
  );
});
