export function InlineError({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="inline-error">
      <p role="alert" className="failure">
        {message}
      </p>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
