import { isOpen, showBidi, type HunkView, type PartKey, type PartStatus, type StopView, type UnitAction } from "@prg/core";
import { useId, type ReactNode } from "react";
import { DiffText } from "./diff-text.js";
import { byFile, hunkId, sameFile } from "./parts.js";
import { ThreadList } from "./thread-list.js";

export type Mark = Extract<UnitAction, { action: "mark" }>["mark"];

const MARKS: readonly { mark: Mark; status: PartStatus; label: string }[] = [
  { mark: "explained", status: "explained", label: "I read and can explain this" },
  { mark: "gap", status: "gap", label: "I have a gap here" },
  { mark: "skip", status: "skipped", label: "skip" },
  { mark: "not_applicable", status: "not_applicable", label: "not applicable" },
];

export interface HunkSlots {
  readonly busy: boolean;
  readonly onMark: (part: PartKey, mark: Mark) => void;
  readonly onMarkFile: (parts: readonly PartKey[], mark: Mark) => void;
  readonly afterHunk?: ((hunk: HunkView) => ReactNode) | undefined;
}

function Hunk({ hunk, busy, onMark, afterHunk }: Omit<HunkSlots, "onMarkFile"> & { hunk: HunkView }) {
  const { part, newRange, text, status, threads } = hunk;
  return (
    <>
      <div className="hunk" id={hunkId(part)} tabIndex={-1}>
        <DiffText path={part.path} text={text} />
        <ThreadList threads={threads} />
        <div className="marks" role="group" aria-label={showBidi(`${part.path}, line ${newRange.start}`)}>
          <p>Status: {status.replace("_", " ")}</p>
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
      {afterHunk?.(hunk)}
    </>
  );
}

const hunkCount = (count: number) => `${count} ${count === 1 ? "hunk" : "hunks"}`;

interface FileMarksProps extends Pick<HunkSlots, "busy" | "onMarkFile"> {
  readonly path: string;
  readonly hunks: readonly HunkView[];
  readonly elsewhere: number;
}

function FileMarks({ path, hunks, elsewhere, busy, onMarkFile }: FileMarksProps) {
  const unmarked = hunks.filter((hunk) => hunk.status === "open").map((hunk) => hunk.part);
  return (
    <div className="file-marks">
      <div className="marks" role="group" aria-label={showBidi(`${path}, whole file`)}>
        <p>This whole file:</p>
        {MARKS.map(({ mark, label }) => (
          <button
            key={mark}
            type="button"
            disabled={busy || unmarked.length === 0}
            onClick={() => onMarkFile(unmarked, mark)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="note">
        {unmarked.length === 0 ? "Every hunk here has a mark." : `Marks ${hunkCount(unmarked.length)} with no mark yet.`}
        {elsewhere > 0 && ` ${hunkCount(elsewhere)} of this file at another stop: not included.`}
      </p>
    </div>
  );
}

interface FileProps extends HunkSlots {
  readonly hunks: readonly HunkView[];
  readonly elsewhere: number;
  readonly named: string;
}

function FileSection({ hunks, elsewhere, named, busy, onMark, onMarkFile, afterHunk }: FileProps) {
  return (
    <div className="file">
      <h4>{showBidi(named)}</h4>
      {hunks.map((hunk) => (
        <Hunk key={hunkId(hunk.part)} hunk={hunk} busy={busy} onMark={onMark} afterHunk={afterHunk} />
      ))}
      {hunks.length > 1 && (
        <FileMarks path={named} hunks={hunks} elsewhere={elsewhere} busy={busy} onMarkFile={onMarkFile} />
      )}
    </div>
  );
}

interface StopProps extends HunkSlots {
  readonly stop: StopView;
  readonly unitHunks: readonly HunkView[];
  readonly open: boolean;
  readonly onToggle: () => void;
}

export function StopSection({ stop, unitHunks, open, onToggle, ...slots }: StopProps) {
  const content = useId();
  const stillOpen = stop.hunks.filter((hunk) => isOpen(hunk.status)).length;
  const severalPrs = new Set(stop.hunks.map((hunk) => hunk.part.pr)).size > 1;
  return (
    <section className="stop">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={content} onClick={onToggle}>
          {showBidi(`${stop.title} (${hunkCount(stop.hunks.length)}, ${stillOpen} open)`)}
        </button>
      </h3>
      <div id={content} hidden={!open}>
        {open &&
          byFile(stop.hunks).map((hunks) => {
            const [{ part }] = hunks;
            const inUnit = unitHunks.filter((hunk) => sameFile(hunk.part, part)).length;
            return (
              <FileSection
                key={`${part.pr} ${part.path}`}
                named={severalPrs ? `#${part.pr} ${part.path}` : part.path}
                hunks={hunks}
                elsewhere={inUnit - hunks.length}
                {...slots}
              />
            );
          })}
      </div>
    </section>
  );
}
