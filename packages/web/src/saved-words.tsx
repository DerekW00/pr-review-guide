import { showBidi } from "@prg/core";

interface SavedWordsProps {
  readonly label: "Your answer" | "Your guess";
  readonly words: string | null;
}

export function SavedWords({ label, words }: SavedWordsProps) {
  if (words === null) return null;
  return (
    <div className="saved-words">
      <p className="note">{label}</p>
      <p className="body">{showBidi(words)}</p>
    </div>
  );
}
