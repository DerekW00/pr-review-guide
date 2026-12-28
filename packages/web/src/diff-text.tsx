import { Fragment, memo, useMemo, useState } from "react";
import { showBidi, type CiteView, type LineRange } from "@prg/core";
import { codeBlocks, type CodeBlock } from "./code-blocks.js";
import { diffLines, type DiffLine } from "./diff-lines.js";
import { colorDiff, type CodeToken } from "./syntax-color.js";

export type CitedLine = Pick<CiteView, "side" | "line" | "lastLine">;

function isCited({ oldNumber, newNumber }: DiffLine, cited: CitedLine | null): boolean {
  const at = cited?.side === "old" ? oldNumber : newNumber;
  return cited !== null && at !== null && at >= cited.line && at <= (cited.lastLine ?? cited.line);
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

function holds(block: CodeBlock | undefined, index: number): boolean {
  return block !== undefined && index > block.start && index <= block.end;
}

function hiddenLabel({ start, end, changed }: CodeBlock): string {
  return `${end - start} lines hidden${changed > 0 ? `, ${changed} changed` : ""}`;
}

interface DiffTextProps {
  readonly path: string;
  readonly text: string;
  readonly oldRange?: LineRange;
  readonly newRange?: LineRange;
  readonly wrap?: boolean;
  readonly cited?: CitedLine | null;
  readonly headerAbove?: boolean;
}

export const DiffText = memo(function DiffText({
  path,
  text,
  oldRange,
  newRange,
  wrap = false,
  cited = null,
  headerAbove = false,
}: DiffTextProps) {
  const ranges =
    oldRange || newRange ? { ...(oldRange ? { oldRange } : {}), ...(newRange ? { newRange } : {}) } : undefined;
  const lines = diffLines(text, ranges);
  const colored = useMemo(() => colorDiff(path, text), [path, text]);
  const numbered = lines.some((line) => line.oldNumber !== null || line.newNumber !== null);
  const blocks = useMemo(() => codeBlocks(diffLines(text)), [text]);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set<number>());
  const [seen, setSeen] = useState({ cited, text });
  if (seen.cited !== cited || seen.text !== text) {
    setSeen({ cited, text });
    const at = lines.findIndex((line) => isCited(line, cited));
    const kept = seen.text === text ? [...hidden].filter((start) => !holds(blocks.get(start), at)) : [];
    setHidden(new Set(kept));
  }
  const isHidden = (index: number) => [...hidden].some((start) => holds(blocks.get(start), index));

  function toggle(start: number) {
    const next = new Set(hidden);
    if (!next.delete(start)) next.add(start);
    setHidden(next);
  }

  return (
    <pre className={wrap ? "diff diff-wrap" : "diff"} tabIndex={0} aria-label={showBidi(`Diff of ${path}`)}>
      {lines.map((line, index) => {
        if (isHidden(index) || (headerAbove && index === 0 && line.kind === "header")) return null;
        const block = blocks.get(index);
        const folded = hidden.has(index);
        return (
          <Fragment key={index}>
          <span className={isCited(line, cited) ? `diff-row ${line.kind} is-cited` : `diff-row ${line.kind}`}>
            {numbered && (
              <span className="diff-gutter" aria-hidden="true">
                <span className="diff-num">{line.oldNumber ?? ""}</span>
                <span className="diff-num">{line.newNumber ?? ""}</span>
              </span>
            )}
            {blocks.size > 0 && (
              <span className="diff-fold">
                {block && (
                  <button
                    type="button"
                    aria-expanded={!folded}
                    aria-label={`${folded ? "Show" : "Hide"} block at line ${line.newNumber ?? line.oldNumber ?? index + 1}`}
                    onClick={() => toggle(index)}
                  >
                    {folded ? "▸" : "▾"}
                  </button>
                )}
              </span>
            )}
            <span className="diff-code">
              <CodeLine text={line.text} tokens={colored.get(index) ?? []} />
            </span>
          </span>
          {folded && block && (
            <button
              type="button"
              className="diff-hidden"
              onClick={(event) => {
                const opener = event.currentTarget.previousElementSibling;
                opener?.querySelector<HTMLElement>(".diff-fold button")?.focus({ preventScroll: true });
                toggle(index);
              }}
            >
              {hiddenLabel(block)}
            </button>
          )}
          </Fragment>
        );
      })}
    </pre>
  );
});
