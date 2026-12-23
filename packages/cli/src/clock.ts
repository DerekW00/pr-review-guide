function two(value: number): string {
  return String(value).padStart(2, "0");
}

export function localIso(at: Date): string {
  const offset = -at.getTimezoneOffset();
  const minutes = Math.abs(offset);
  const date = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const time = `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
  const zone = `${offset < 0 ? "-" : "+"}${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
  return `${date}T${time}${zone}`;
}

export function clockFrom(start?: string): () => Date {
  if (start === undefined) return () => new Date();
  const from = Date.parse(start);
  const called = performance.now();
  return () => new Date(from + (performance.now() - called));
}
