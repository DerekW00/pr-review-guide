import { showBidi, type CaseView, type StudyItemState } from "@prg/core";
import { useEffect, useId, useRef } from "react";
import { useWrapLines } from "./app.js";
import { AnswerForm, PointsForm } from "./answer-forms.js";
import { DRAFT_LABEL } from "./card-panel.js";
import { DiffText } from "./diff-text.js";
import { SavedWords } from "./saved-words.js";

const EXTRA_PRACTICE =
  "Extra practice. This does not move the card forward: meetings count only on your own changes.";
const CHANGED = "This PR has changed since the case was written. The code below is from the commit in the case.";

interface CaseProps {
  readonly view: CaseView;
  readonly state: StudyItemState;
  readonly busy: boolean;
  readonly onAnswer: (words: string) => Promise<boolean>;
  readonly onMark: (ticked: string[]) => Promise<boolean>;
}

function Part({ heading, text }: { heading: string; text: string }) {
  return (
    <div>
      <h4>{heading}</h4>
      <p>{showBidi(text)}</p>
    </div>
  );
}

function Reveal({ view: { reveal, url, words }, state, busy, onMark }: CaseProps) {
  if (!reveal) return null;
  const { decision, look, limits, points } = reveal;
  return (
    <div className="study-reveal">
      <Part heading="Decision" text={decision} />
      <Part heading="What to look at" text={look} />
      {limits !== null && <Part heading="Limits" text={limits} />}
      <SavedWords label="Your answer" words={words} />
      <div>
        <h4>Points</h4>
        {state === "answered" ? (
          <PointsForm
            draft={["points", url]}
            points={points}
            legend="Which points did your answer cover?"
            busy={busy}
            onSave={onMark}
          />
        ) : (
          <ul>
            {points.map((point) => (
              <li key={point.id}>{showBidi(point.text)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function StudyCase(props: CaseProps) {
  const wrapLines = useWrapLines();
  const { view, state, busy, onAnswer } = props;
  const { title, draft, question, repo, pr, url, license, path, commit, code, changed } = view;
  const heading = useId();
  const prevState = useRef<StudyItemState>(state);
  const answeredRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (prevState.current === "open" && state === "answered") {
      answeredRef.current?.focus();
    }
    prevState.current = state;
  }, [state]);

  return (
    <section className="card study-case" aria-labelledby={heading}>
      <h3 id={heading} className="study-card-title">
        {showBidi(title)}
      </h3>
      {changed && <p className="study-notice">{CHANGED}</p>}
      <figure className="study-code-pane">
        <figcaption className="study-code-head">{showBidi(`${path}, commit ${commit.slice(0, 7)}`)}</figcaption>
        <DiffText path={path} text={code} wrap={wrapLines} />
      </figure>
      {state === "open" ? (
        <AnswerForm draft={["answer", url]} question={question} busy={busy} onSave={onAnswer} skip={null} />
      ) : (
        <p className="study-question">{showBidi(question)}</p>
      )}
      {state === "answered" && (
        <p ref={answeredRef} tabIndex={-1} className="saved-note">
          Answer recorded.
        </p>
      )}
      <Reveal {...props} />
      <div className="facts">
        <p>{EXTRA_PRACTICE}</p>
        <p>{showBidi(`Repository ${repo}, license ${license}`)}</p>
        <p>
          <a href={showBidi(url)} target="_blank" rel="noreferrer">
            {showBidi(`${repo}#${pr}`)}
          </a>
        </p>
        {draft && <p className="draft-note">{DRAFT_LABEL}</p>}
      </div>
    </section>
  );
}
