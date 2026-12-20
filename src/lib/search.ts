/** Makes user input safe inside a PostgREST ilike filter. */
export function likeTerm(input: string) {
  const clean = input.replace(/[,()"\\%_*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return clean.length >= 2 ? `%${clean}%` : null;
}
