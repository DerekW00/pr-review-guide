import type { QueueView } from "@prg/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Api } from "./api.js";
import { isStudy, readHash, STUDY_HASH } from "./location.js";
import { QueueScreen } from "./queue-screen.js";
import type { StudyApi } from "./study-api.js";
import { StudyPage } from "./study-page.js";
import { UnitScreen } from "./unit-screen.js";

function onHashChange(changed: () => void): () => void {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

function StudyLink({ study }: { study: StudyApi }) {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    study.view().then(
      ({ due }) => shown && setLabel(`Study (${due} due)`),
      () => shown && setLabel("Study"),
    );
    return () => {
      shown = false;
    };
  }, [study]);

  return label === null ? null : <a href={STUDY_HASH}>{label}</a>;
}

function QueuePage({ api }: { api: Api }) {
  const [view, setView] = useState<QueueView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    api.queue().then(
      (loaded) => shown && setView(loaded),
      (error: unknown) => shown && setFailure(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      shown = false;
    };
  }, [api]);

  if (failure !== null) return <p role="alert">{failure}</p>;
  return view ? <QueueScreen view={view} /> : <p>Loading…</p>;
}

export function App({ api, study = null }: { api: Api | null; study?: StudyApi | null }) {
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash);
  const { unit } = readHash(hash);

  if (!api) {
    return (
      <main>
        <p>Start the page with prg open</p>
      </main>
    );
  }
  function screen(api: Api) {
    if (unit !== null) return <UnitScreen key={unit} id={unit} api={api} />;
    if (study && isStudy(hash)) return <StudyPage study={study} />;
    return (
      <>
        {study && <StudyLink study={study} />}
        <QueuePage api={api} />
      </>
    );
  }
  return <main>{screen(api)}</main>;
}
