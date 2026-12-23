import type { ReviewThread } from "@prg/core";

function place({ path, line, side, outdated }: ReviewThread): string {
  const at = line === null || side === "file" ? "whole file" : `${side} line ${line}`;
  return `${path}, ${at}${outdated ? ", outdated" : ""}`;
}

export function ThreadList({ threads }: { threads: readonly ReviewThread[] }) {
  if (threads.length === 0) return null;
  return (
    <ul className="threads" aria-label="Review threads">
      {threads.map((thread, index) => (
        <li key={index}>
          <p className="place">{place(thread)}</p>
          {thread.comments.map((comment, position) => (
            <div key={position}>
              <p className="author">{comment.author}</p>
              <p className="body">{comment.body}</p>
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}
