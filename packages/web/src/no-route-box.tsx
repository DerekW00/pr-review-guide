import { showBidi, type GuideView, type PrRef } from "@prg/core";
import { useId } from "react";

const WHY_NONE: Readonly<Record<Exclude<GuideView["state"], "open"> | "none", string>> = {
  none: "No guide yet.",
  outdated: "The stored guide is outdated: the pull request changed.",
  unreadable: "The stored guide cannot be read.",
};

export type MissingGuide = keyof typeof WHY_NONE;

export function whyNoGuide(missing: MissingGuide): string {
  return WHY_NONE[missing];
}

interface NoRouteBoxProps {
  readonly missing: MissingGuide;
  readonly repository: Pick<PrRef, "owner" | "repo">;
  readonly settingsFile: string | undefined;
}

export function NoRouteBox({ missing, repository: { owner, repo }, settingsFile }: NoRouteBoxProps) {
  const heading = useId();
  return (
    <section className="no-route" aria-labelledby={heading}>
      <h2 id={heading} className="sr-only">No guide</h2>
      {settingsFile === undefined ? (
        <p>
          {whyNoGuide(missing)} prg cannot use a model for this unit now.
        </p>
      ) : (
        <RouteSetting missing={missing} name={`${owner}/${repo}`} settingsFile={settingsFile} />
      )}
    </section>
  );
}

function RouteSetting({
  missing,
  name,
  settingsFile,
}: {
  readonly missing: MissingGuide;
  readonly name: string;
  readonly settingsFile: string;
}) {
  return (
    <>
      <p>{whyNoGuide(missing)} To get one, add this line to settings.json and reload:</p>
      <code className="no-route-setting">{showBidi(`"modelRoute": { "${name}": "cli" }`)}</code>
      <p className="meta">It sends the changed code and the PR description to your writer. The default is Claude on your plan sign-in.</p>
      <details className="meta">
        <summary>Where is this file?</summary>
        <p className="mono">{showBidi(settingsFile)}</p>
        <p>
          To pay with an API key, write <span className="mono">api</span> instead of <span className="mono">cli</span>.
        </p>
      </details>
    </>
  );
}
