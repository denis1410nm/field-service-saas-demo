/** Small CSV reader: commas or semicolons, quoted cells, doubled quotes. */
export function parseCsv(text: string) {
  const firstLine = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const sep = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

export type ImportRow = { name: string; email: string; phone: string; address: string; tags: string };

/** Maps a spreadsheet with a header row to customers. Name and address are required. */
export function toCustomers(rows: string[][]) {
  const header = (rows[0] ?? []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const column = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const at = {
    name: column("name", "customer", "customer name", "full name"),
    email: column("email", "e-mail"),
    phone: column("phone", "phone number", "mobile"),
    address: column("address", "service address", "street"),
    tags: column("tags"),
  };
  if (at.name < 0 || at.address < 0) return null;
  const good: ImportRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const value = (i: number) => (i < 0 ? "" : (r[i] ?? "").trim());
    const row = {
      name: value(at.name).slice(0, 120),
      email: value(at.email).toLowerCase().slice(0, 160),
      phone: value(at.phone).slice(0, 40),
      address: value(at.address).slice(0, 250),
      tags: value(at.tags),
    };
    if (row.name.length < 2 || row.address.length < 5) skipped++;
    else good.push(row);
  }
  return { rows: good, skipped };
}
