import { showBidi, type ReviewThread } from "@prg/core";
import { PathText } from "./path-text.js";

function locationSuffix({ line, side, outdated }: ReviewThread): string {
  const at = line === null || side === "file" ? "whole file" : `${side} line ${line}`;
  return `, ${at}${outdated ? ", outdated" : ""}`;
}

export function ThreadList({ threads }: { threads: readonly ReviewThread[] }) {
  if (threads.length === 0) return null;
  return (
    <ul className="threads" aria-label="Review threads">
      {threads.map((thread, index) => (
        <li key={index} className="thread">
          <p className="place">
            <PathText path={thread.path} />
            {locationSuffix(thread)}
          </p>
          {thread.comments.map((comment, position) => (
            <div key={position} className={position === 0 ? "thread-comment" : "thread-comment thread-reply"}>
              <p className="author">{showBidi(comment.author)}</p>
              <p className="body">{showBidi(comment.body)}</p>
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}
