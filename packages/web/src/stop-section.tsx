import { isOpen, showBidi, type HunkView, type PartStatus, type StopView, type UnitAction } from "@prg/core";
import { useId, type ReactNode } from "react";
import { DiffText } from "./diff-text.js";
import { ThreadList } from "./thread-list.js";

export type Mark = Extract<UnitAction, { action: "mark" }>["mark"];

const MARKS: readonly { mark: Mark; status: PartStatus; label: string }[] = [
  { mark: "explained", status: "explained", label: "I read and can explain this" },
  { mark: "gap", status: "gap", label: "I have a gap here" },
  { mark: "skip", status: "skipped", label: "skip" },
  { mark: "not_applicable", status: "not_applicable", label: "not applicable" },
];

interface MarkProps {
  readonly busy: boolean;
  readonly onMark: (part: HunkView["part"], mark: Mark) => void;
}

function Hunk({ hunk: { part, newRange, text, status, threads }, busy, onMark }: MarkProps & { hunk: HunkView }) {
  return (
    <div className="hunk">
      <h4>{showBidi(part.path)}</h4>
      <DiffText path={part.path} text={text} />
      <p>Status: {status.replace("_", " ")}</p>
      <ThreadList threads={threads} />
      <div className="marks" role="group" aria-label={showBidi(`${part.path}, line ${newRange.start}`)}>
        {MARKS.map(({ mark, status: marked, label }) => (
          <button
            key={mark}
            type="button"
            aria-pressed={status === marked}
            disabled={busy}
            onClick={() => onMark(part, mark)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface StopProps extends MarkProps {
  readonly stop: StopView;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children?: ReactNode;
}

export function StopSection({ stop, open, onToggle, busy, onMark, children }: StopProps) {
  const content = useId();
  const total = stop.hunks.length;
  const stillOpen = stop.hunks.filter((hunk) => isOpen(hunk.status)).length;
  return (
    <section className="stop">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={content} onClick={onToggle}>
          {showBidi(`${stop.title} (${total} ${total === 1 ? "hunk" : "hunks"}, ${stillOpen} open)`)}
        </button>
      </h3>
      <div id={content} hidden={!open}>
        {children}
        {open &&
          stop.hunks.map((hunk) => (
            <Hunk
              key={JSON.stringify([hunk.part.pr, hunk.part.path, hunk.part.contentHash, hunk.part.occurrence])}
              hunk={hunk}
              busy={busy}
              onMark={onMark}
            />
          ))}
      </div>
    </section>
  );
}
