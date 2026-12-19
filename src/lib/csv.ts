// CSV cells starting with = + - @ (or control chars) can run as formulas in
// Excel. Prefix them with a quote so they stay plain text.
export function csvCell(value: string | number | null) {
  let s = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
