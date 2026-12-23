import { showBidi, type CaseView, type StudyItemState } from "@prg/core";
import { useId } from "react";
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
    <>
      <h4>{heading}</h4>
      <p>{showBidi(text)}</p>
    </>
  );
}

function Reveal({ view: { reveal, url, words }, state, busy, onMark }: CaseProps) {
  if (!reveal) return null;
  const { decision, look, limits, points } = reveal;
  return (
    <>
      <Part heading="Decision" text={decision} />
      <Part heading="What to look at" text={look} />
      {limits !== null && <Part heading="Limits" text={limits} />}
      <SavedWords label="Your answer" words={words} />
      <h4>Points</h4>
      {state === "answered" ? (
        <PointsForm draft={["points", url]} points={points} legend="Which points did your answer cover?" busy={busy} onSave={onMark} />
      ) : (
        <ul>
          {points.map((point) => (
            <li key={point.id}>{showBidi(point.text)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function StudyCase(props: CaseProps) {
  const { view, state, busy, onAnswer } = props;
  const { title, draft, question, repo, pr, url, license, path, commit, code, changed } = view;
  const heading = useId();
  return (
    <section className="card" aria-labelledby={heading}>
      <h3 id={heading}>{showBidi(title)}</h3>
      {changed && <p>{CHANGED}</p>}
      <figure>
        <figcaption>{showBidi(`${path}, commit ${commit.slice(0, 7)}`)}</figcaption>
        <DiffText path={path} text={code} />
      </figure>
      {state === "open" ? (
        <AnswerForm draft={["answer", url]} question={question} busy={busy} onSave={onAnswer} skip={null} />
      ) : (
        <p>{showBidi(question)}</p>
      )}
      {state === "answered" && <p>Answer recorded.</p>}
      <Reveal {...props} />
      <div className="facts">
        <p>{EXTRA_PRACTICE}</p>
        <p>{showBidi(`Repository ${repo}, license ${license}`)}</p>
        <p>
          <a href={showBidi(url)} target="_blank" rel="noreferrer">
            {showBidi(`${repo}#${pr}`)}
          </a>
        </p>
        {draft && <p>{DRAFT_LABEL}</p>}
      </div>
    </section>
  );
}
