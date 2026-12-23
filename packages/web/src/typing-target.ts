const FIELD_TAGS: ReadonlySet<string> = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const CHOICE_TYPES: ReadonlySet<string> = new Set(["radio", "checkbox"]);

function isContentEditable(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  const host = element.closest("[contenteditable]");
  if (!host) return false;
  const value = host.getAttribute("contenteditable");
  return value !== null && value.toLowerCase() !== "false";
}

export function isField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return FIELD_TAGS.has(target.tagName) || isContentEditable(target);
}

export function takesLetters(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement && CHOICE_TYPES.has(target.type)) return false;
  return isField(target);
}
