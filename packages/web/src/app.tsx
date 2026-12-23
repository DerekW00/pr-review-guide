import type { QueueView } from "@prg/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Api } from "./api.js";
import { readHash } from "./location.js";
import { QueueScreen } from "./queue-screen.js";

function onHashChange(changed: () => void): () => void {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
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

export function App({ api }: { api: Api | null }) {
  const unit = useSyncExternalStore(onHashChange, () => readHash(window.location.hash).unit);

  if (!api) {
    return (
      <main>
        <p>Start the page with prg open</p>
      </main>
    );
  }
  return (
    <main>
      {unit === null ? (
        <QueuePage api={api} />
      ) : (
        <>
          <a href="#">Queue</a>
          <h1>{unit}</h1>
        </>
      )}
    </main>
  );
}
