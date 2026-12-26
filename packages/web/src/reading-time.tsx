import { minutesText, showBidi, type ReadingTimeRequest, type ReadingView, type UnitView } from "@prg/core";
import { useEffect, useRef, useState } from "react";
import { InlineError } from "./inline-error.js";

export const READING_PLACE = "reading-time";
export const READING_LINE_PLACE = "reading-line";

export type ChangeReadingTime = (request: ReadingTimeRequest) => Promise<boolean>;

export function readAllText({ depth, minutes }: Pick<UnitView, "depth" | "minutes">): string {
  const kind = depth === "Skim" || depth === "Standard" ? "Skim and Standard" : "Deep and Critical";
  const from = minutes.units > 0 ? `from size and your last ${minutes.units} ${kind} units` : "from size";
  return `${minutesText(minutes)} to read all of it · ${from}`;
}

interface ReadingLineProps {
  readonly keptIn: ReadingView["keptIn"];
  readonly busy: boolean;
  readonly onTurnOff: () => void;
}

export function ReadingLine({ keptIn: { folder, host }, busy, onTurnOff }: ReadingLineProps) {
  return (
    <span className="reading-line">
      {showBidi(`prg keeps your reading time in ${folder} on ${host}.`)}{" "}
      <button
        type="button"
        className="reading-switch"
        aria-label="Turn off reading time"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) onTurnOff();
        }}
      >
        Turn off
      </button>
    </span>
  );
}

function aboutText(reading: ReadingView | undefined): string {
  if (!reading) return "Reading time is off. Nothing is measured.";
  const { host, folder } = reading.keptIn;
  if (reading.unreadable) return `prg cannot read the time file of this unit in ${folder} on ${host}. It keeps no time for it.`;
  return `prg keeps how long each section of a guide was on this page. The files are in ${folder} on ${host}.`;
}

interface ReadingBlockProps {
  readonly reading: ReadingView | undefined;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onDismissError: () => void;
  readonly onChange: ChangeReadingTime;
}

export function ReadingBlock({ reading, busy, error, onDismissError, onChange }: ReadingBlockProps) {
  const [asking, setAsking] = useState(false);
  const askRef = useRef<HTMLButtonElement | null>(null);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const backToAsk = useRef(false);

  useEffect(() => {
    if (asking) keepRef.current?.focus();
    else if (backToAsk.current) askRef.current?.focus();
    backToAsk.current = asking;
  }, [asking]);

  return (
    <details className="guide-more reading-time">
      <summary>Reading time</summary>
      <p>{showBidi(aboutText(reading))}</p>
      <div className="reading-time-actions">
        <button
          type="button"
          className="btn btn-sm"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) void onChange({ on: !reading });
          }}
        >
          {reading ? "Turn off" : "Turn on"}
        </button>
        {asking ? (
          <div className="skip-confirm" role="group" aria-label="Delete all reading times">
            <span>This deletes the times of all units, in all record folders. Your marks stay.</span>
            <button
              type="button"
              className="btn btn-sm"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busy) void onChange({ delete: "all" }).finally(() => setAsking(false));
              }}
            >
              Delete
            </button>
            <button ref={keepRef} type="button" className="btn btn-sm" onClick={() => setAsking(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button
            ref={askRef}
            type="button"
            className="btn btn-sm"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) setAsking(true);
            }}
          >
            Delete all reading times
          </button>
        )}
      </div>
      {error !== null && <InlineError message={error} onDismiss={onDismissError} />}
    </details>
  );
}
