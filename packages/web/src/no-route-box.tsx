import { showBidi, type GuideView, type PrRef } from "@prg/core";
import { useId } from "react";

const WHY_NONE: Readonly<Record<Exclude<GuideView["state"], "open"> | "none", string>> = {
  none: "There is no guide for this unit yet.",
  outdated: "The stored guide is outdated: the pull request has other commits now.",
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
      <h2 id={heading}>No guide</h2>
      {settingsFile === undefined ? (
        <p>
          {whyNoGuide(missing)} prg cannot use a model for this unit now. The hunks are below in rule order.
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
      <p>
        {whyNoGuide(missing)} The page needs a model route to write one, <span className="mono">cli</span> or{" "}
        <span className="mono">api</span>. To turn one on, put this in{" "}
        <span className="mono">{showBidi(settingsFile)}</span> and reload the page:
      </p>
      <code className="no-route-setting">{showBidi(`"modelRoute": { "${name}": "cli" }`)}</code>
      <p className="meta">
        <span className="mono">cli</span> starts with your plan sign-in, <span className="mono">api</span> with an API
        key. Then you can choose the writer here. Both send the changed code to the model. Until then, the hunks are
        below in rule order.
      </p>
    </>
  );
}
