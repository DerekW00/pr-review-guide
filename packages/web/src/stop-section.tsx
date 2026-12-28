import { showBidi, type CiteView, type HunkView, type PartKey, type StopView } from "@prg/core";
import { useId, useState, type ReactNode } from "react";
import { hunkContext } from "./diff-lines.js";
import { DiffText } from "./diff-text.js";
import { isFirstClick } from "./mark-buttons.js";
import {
  hunkAtLine,
  hunkCountLabel,
  hunkGroupLabel,
  lineLabel,
  MARKS,
  STATUS_SIGNS,
  STATUS_WORDS,
  type Mark,
} from "./marks.js";
import { isFolded, type Folds } from "./folds.js";
import { byFile, hunkId, sameFile } from "./parts.js";
import { PathText } from "./path-text.js";
import { MarkState } from "./mark-notes.js";
import { markPlace, type PlaceErrors } from "./use-unit-screen.js";

export type { Mark };

export interface HunkSlots {
  readonly savingMark: string | null;
  readonly markErrors: PlaceErrors;
  readonly onDismissMarkError: (place: string) => void;
  readonly currentHunk: string | null;
  readonly folds: Folds;
  readonly wrapLines: boolean;
  readonly cited: CiteView | null;
  readonly locked: boolean;
  readonly onSelect: (part: PartKey) => void;
  readonly onFold: (hunks: readonly HunkView[], folded: boolean) => void;
  readonly onMarkFile: (fileKey: string, parts: readonly PartKey[], mark: Mark) => void;
  readonly beforeHunk?: ((hunk: HunkView) => ReactNode) | undefined;
  readonly afterHunk?: ((hunk: HunkView) => ReactNode) | undefined;
}

function Hunk({
  hunk,
  currentHunk,
  folds,
  wrapLines,
  cited,
  locked,
  savingMark,
  markErrors,
  onDismissMarkError,
  onSelect,
  onFold,
  beforeHunk,
  afterHunk,
}: Omit<HunkSlots, "onMarkFile"> & {
  hunk: HunkView;
}) {
  const { part, oldRange, newRange, text, status } = hunk;
  const id = hunkId(part);
  const current = currentHunk === id;
  const folded = isFolded(folds, hunk);
  const rangeText = lineLabel(oldRange, newRange);
  const context = hunkContext(text);
  const markText = STATUS_WORDS[status];
  const sign = STATUS_SIGNS[status];
  const place = markPlace(id);
  const readerIsElsewhere = !current || locked;

  return (
    <div className="hunk-wrap" onFocus={() => onSelect(part)} onClick={() => onSelect(part)}>
      {beforeHunk?.(hunk)}
      <div
        className={folded ? "hunk is-folded" : "hunk"}
        id={id}
        role="group"
        aria-label={showBidi(hunkGroupLabel(hunk))}
        tabIndex={-1}
        data-current={current ? "true" : undefined}
      >
        <div
          className="hunk-bar"
          onClick={(event) => {
            event.stopPropagation();
            onSelect(part);
            onFold([hunk], !folded);
          }}
        >
          <div className="hunk-bar-left">
            <span className="hunk-chevron" aria-hidden="true">
              {folded ? "▸" : "▾"}
            </span>
            {folded && (
              <span className="hunk-folded-path">
                <PathText path={part.path} />
              </span>
            )}
            <span className="hunk-range">{rangeText}</span>
            {!folded && context !== "" && <code className="hunk-context">{showBidi(context)}</code>}
          </div>
          <div className="hunk-bar-right">
            {status !== "open" && (
              <span className="status-tag">
                <span className="status-sign" aria-hidden="true">
                  {sign}
                </span>{" "}
                {markText}
              </span>
            )}
            <button type="button" className="btn btn-sm btn-ghost hunk-fold-btn" aria-expanded={!folded}>
              {folded ? "Show code" : "Hide code"}
            </button>
          </div>
        </div>
        {readerIsElsewhere && (
          <MarkState
            saving={savingMark === place}
            error={markErrors.get(place)}
            onDismiss={() => onDismissMarkError(place)}
          />
        )}
        {!folded && (
          <DiffText
            path={part.path}
            text={text}
            oldRange={oldRange}
            newRange={newRange}
            wrap={wrapLines}
            headerAbove
            cited={cited !== null && hunkAtLine([hunk], cited) !== null ? cited : null}
          />
        )}
      </div>
      {afterHunk?.(hunk)}
    </div>
  );
}

interface FileMarksProps
  extends Pick<HunkSlots, "savingMark" | "markErrors" | "onDismissMarkError" | "locked" | "onMarkFile"> {
  readonly fileKey: string;
  readonly path: string;
  readonly hunks: readonly HunkView[];
  readonly elsewhere: number;
}

function FileMarks({
  fileKey,
  path,
  hunks,
  elsewhere,
  savingMark,
  markErrors,
  onDismissMarkError,
  locked,
  onMarkFile,
}: FileMarksProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const unmarked = hunks.filter((hunk) => hunk.status === "open").map((hunk) => hunk.part);
  const alreadyMarked = hunks.length - unmarked.length;
  const place = `file:${fileKey}`;

  if (locked) return null;

  return (
    <div className="file-marks">
      <button
        type="button"
        className="btn btn-sm file-mark-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        Mark whole file
      </button>
      <div id={panelId} className="file-mark-panel" hidden={!open}>
        {open && (
          <>
            <p className="note">
              {unmarked.length === 0
                ? "Every hunk here has a mark."
                : `Marks ${hunkCountLabel(unmarked.length)} with no mark yet.`}
              {unmarked.length > 0 && alreadyMarked > 0 && ` ${hunkCountLabel(alreadyMarked)} with a mark: not included.`}
              {elsewhere > 0 && ` ${hunkCountLabel(elsewhere)} of this file at another stop: not included.`}
            </p>
            <div className="marks" role="group" aria-label={showBidi(`${path}, whole file`)}>
              {MARKS.map(({ mark, label }) => (
                <button
                  key={mark}
                  type="button"
                  className="btn btn-sm mark-btn-equal"
                  disabled={unmarked.length === 0}
                  aria-disabled={savingMark !== null || undefined}
                  onClick={(event) => {
                    if (isFirstClick(event)) onMarkFile(fileKey, unmarked, mark);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <MarkState
        saving={savingMark === place}
        error={markErrors.get(place)}
        onDismiss={() => onDismissMarkError(place)}
      />
    </div>
  );
}

interface FileProps extends HunkSlots {
  readonly fileKey: string;
  readonly hunks: readonly HunkView[];
  readonly elsewhere: number;
  readonly named: string;
}

function FileSection({ fileKey, hunks, elsewhere, named, ...slots }: FileProps) {
  const folded = hunks.every((hunk) => isFolded(slots.folds, hunk));
  return (
    <div className="file">
      <div className="file-header">
        <h4 className="file-path">
          <button type="button" className="file-toggle" aria-expanded={!folded} onClick={() => slots.onFold(hunks, !folded)}>
            <PathText path={named} />
          </button>
        </h4>
        {hunks.length > 1 && (
          <FileMarks
            fileKey={fileKey}
            path={named}
            hunks={hunks}
            elsewhere={elsewhere}
            savingMark={slots.savingMark}
            markErrors={slots.markErrors}
            onDismissMarkError={slots.onDismissMarkError}
            locked={slots.locked}
            onMarkFile={slots.onMarkFile}
          />
        )}
      </div>
      {hunks.map((hunk) => (
        <Hunk key={hunkId(hunk.part)} hunk={hunk} {...slots} />
      ))}
    </div>
  );
}

interface StopFilesProps extends HunkSlots {
  readonly stop: StopView;
  readonly unitHunks: readonly HunkView[];
}

export function StopFiles({ stop, unitHunks, ...slots }: StopFilesProps) {
  const severalPrs = new Set(stop.hunks.map((hunk) => hunk.part.pr)).size > 1;
  return byFile(stop.hunks).map((hunks) => {
    const [{ part }] = hunks;
    const inUnit = unitHunks.filter((hunk) => sameFile(hunk.part, part)).length;
    return (
      <FileSection
        key={`${part.pr} ${part.path}`}
        fileKey={`${stop.id}:${part.pr}:${part.path}`}
        named={severalPrs ? `#${part.pr} ${part.path}` : part.path}
        hunks={hunks}
        elsewhere={inUnit - hunks.length}
        {...slots}
      />
    );
  });
}

interface StopProps extends StopFilesProps {
  readonly open: boolean;
  readonly onToggle: () => void;
}

export function StopSection({ stop, unitHunks, open, onToggle, ...slots }: StopProps) {
  const content = useId();
  const unmarked = stop.hunks.filter((hunk) => hunk.status === "open").length;
  return (
    <section className="stop">
      <h3 className="stop-header">
        <button type="button" className="stop-toggle" aria-expanded={open} aria-controls={content} onClick={onToggle}>
          {showBidi(`${stop.title} (${hunkCountLabel(stop.hunks.length)}, ${unmarked} with no mark)`)}
        </button>
      </h3>
      <div id={content} hidden={!open}>
        {open && <StopFiles stop={stop} unitHunks={unitHunks} {...slots} />}
      </div>
    </section>
  );
}
