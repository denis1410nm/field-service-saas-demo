"use server";

import { revalidatePath } from "next/cache";
import { getSession, isStaff } from "@/lib/session";
import { parseCsv, toCustomers } from "@/lib/csv-parse";
import { parseTags } from "@/lib/tags";

export type ImportState = { error?: string; message?: string };

const MAX_ROWS = 500;

export async function importCustomers(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > 500_000) return { error: "The file is too large (500 KB at most)." };

  const parsed = toCustomers(parseCsv(await file.text()));
  if (!parsed) return { error: "The first row must name the columns, including name and address." };
  if (parsed.rows.length > MAX_ROWS) return { error: `Import at most ${MAX_ROWS} customers at a time.` };

  // Skip people already on file, matched by email.
  const { data: existing } = await supabase.from("customers").select("email").not("email", "is", null);
  const seen = new Set((existing ?? []).map((c) => String(c.email).toLowerCase()));
  let added = 0;
  let duplicates = 0;
  for (const row of parsed.rows) {
    if (row.email && seen.has(row.email)) {
      duplicates++;
      continue;
    }
    const { data: customer } = await supabase
      .from("customers")
      .insert({ company_id: companyId, name: row.name, email: row.email || null, phone: row.phone || null, tags: parseTags(row.tags) })
      .select("id")
      .single();
    if (!customer) continue;
    await supabase.from("locations").insert({ company_id: companyId, customer_id: customer.id, address: row.address });
    if (row.email) seen.add(row.email);
    added++;
  }
  revalidatePath("/customers");
  return { message: `Imported ${added}. Already on file: ${duplicates}. Incomplete rows: ${parsed.skipped}.` };
}
