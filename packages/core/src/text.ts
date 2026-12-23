export function showBidi(text: string): string {
  return text.replace(/\p{Bidi_Control}/gu, (control) => `\\u${control.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}

export function plainLine(text: string): string {
  return showBidi(text).replace(/\p{Cc}/gu, "\uFFFD");
}
