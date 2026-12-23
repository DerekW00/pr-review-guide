import { showBidi } from "@prg/core";
import { Fragment } from "react";

export function PathText({ path }: { path: string }) {
  const safe = showBidi(path);
  const parts = safe.split("/");
  if (parts.length <= 1) return <>{safe}</>;
  return (
    <>
      {parts.map((segment, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <>
              /<wbr />
            </>
          )}
          {segment}
        </Fragment>
      ))}
    </>
  );
}
