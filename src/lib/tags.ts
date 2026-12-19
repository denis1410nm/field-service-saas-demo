// "Gold member, Pets" -> ["Gold member", "Pets"] (max 6, short, no duplicates)
export function parseTags(input: string) {
  const seen = new Set<string>();
  for (const raw of input.split(",")) {
    const t = raw.trim().slice(0, 24);
    if (t) seen.add(t);
  }
  return [...seen].slice(0, 6);
}
