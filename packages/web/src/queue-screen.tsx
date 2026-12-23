import { showBidi, WAYS_OUT, type QueueItem, type QueueView } from "@prg/core";
import { unitHash } from "./location.js";

function UnitEntry({ item: { id, depth, timeBand, prs, fits, overridden } }: { item: QueueItem }) {
  return (
    <li>
      <a href={unitHash(id)}>{id}</a>
      <p className="title">{showBidi(prs[0]?.title ?? "")}</p>
      <p>
        {depth}
        {overridden && " (changed by you)"} · {timeBand.lowMinutes} to {timeBand.highMinutes} min · {fits ? "fits" : "does not fit"}
        {prs.length > 1 && ` · stack of ${prs.length}`}
      </p>
      {!fits && <p>Ways out: {WAYS_OUT.join(", ")}</p>}
    </li>
  );
}

export function QueueScreen({ view: { dailyMinutes, items, unread, searchIncomplete } }: { view: QueueView }) {
  return (
    <>
      <h1>Queue</h1>
      <p>{dailyMinutes} minutes</p>
      {items.length === 0 ? (
        <p>No open units.</p>
      ) : (
        <ul className="queue">
          {items.map((item) => (
            <UnitEntry key={item.id} item={item} />
          ))}
        </ul>
      )}
      {unread > 0 && <p>Could not read: {unread}</p>}
      {searchIncomplete && <p>Search incomplete: GitHub returned only part of the list</p>}
    </>
  );
}
