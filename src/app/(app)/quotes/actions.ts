"use server";

import { depositCents } from "@/lib/payments";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { quoteTotals, type QuoteItem } from "@/lib/quotes";

export type QuoteFormState = { error?: string; ok?: boolean };

type Supabase = Awaited<ReturnType<typeof getSession>>["supabase"];

async function refreshTotal(supabase: Supabase, quoteId: string) {
  const [{ data: quote }, { data: items }] = await Promise.all([
    supabase.from("quotes").select("tax_bps").eq("id", quoteId).single(),
    supabase
      .from("quote_items")
      .select("quantity, unit_price_cents, optional, selected, tier")
      .eq("quote_id", quoteId),
  ]);
  const total = quoteTotals(
    (items ?? []) as Pick<QuoteItem, "quantity" | "unit_price_cents" | "optional" | "selected">[],
    (quote?.tax_bps as number) ?? 0,
  ).total;
  await supabase.from("quotes").update({ total_cents: total }).eq("id", quoteId);
}

const createSchema = z.object({
  locationId: z.string().uuid("Choose a customer address."),
  title: z.string().trim().min(2, "Enter a title.").max(160),
  intro: z.string().trim().max(2000),
  requestId: z.string().uuid().or(z.literal("")),
});

export async function createQuote(
  _prev: QuoteFormState,
  formData: FormData,
): Promise<QuoteFormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const { data: location } = await supabase
    .from("locations")
    .select("customer_id")
    .eq("id", v.locationId)
    .single();
  if (!location) return { error: "Address not found." };

  const validUntil = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const { data: quote, error } = await supabase
    .from("quotes")
    .insert({
      company_id: companyId,
      customer_id: location.customer_id,
      location_id: v.locationId,
      request_id: v.requestId || null,
      title: v.title,
      intro: v.intro || null,
      terms: "Payment is due on completion of the work. This quote is valid until the date shown.",
      valid_until: validUntil,
    })
    .select("id")
    .single();
  if (error || !quote) return { error: "Could not create the quote." };

  if (v.requestId) {
    await supabase.from("service_requests").update({ status: "quoted" }).eq("id", v.requestId);
    revalidatePath("/requests");
  }
  revalidatePath("/quotes");
  redirect(`/quotes/${quote.id}`);
}

const metaSchema = z.object({
  quoteId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  intro: z.string().trim().max(2000),
  terms: z.string().trim().max(2000),
  taxPercent: z.coerce.number().min(0).max(30),
  validUntil: z.string(),
  depositPercent: z.coerce.number().int().min(0).max(100).default(0),
});

export async function updateQuoteMeta(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = metaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;

  await supabase
    .from("quotes")
    .update({
      title: v.title,
      intro: v.intro || null,
      terms: v.terms || null,
      tax_bps: Math.round(v.taxPercent * 100),
      valid_until: v.validUntil || null,
      deposit_percent: v.depositPercent,
    })
    .eq("id", v.quoteId)
    .in("status", ["draft", "changes_requested"]);
  await refreshTotal(supabase, v.quoteId);
  revalidatePath(`/quotes/${v.quoteId}`);
}

const itemSchema = z.object({
  quoteId: z.string().uuid(),
  description: z.string().trim().min(1).max(300),
  quantity: z.coerce.number().int().min(1).max(1000),
  price: z.coerce.number().min(0).max(1_000_000),
});

export async function addQuoteItem(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = itemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;

  const { count } = await supabase
    .from("quote_items")
    .select("id", { count: "exact", head: true })
    .eq("quote_id", v.quoteId);

  await supabase.from("quote_items").insert({
    company_id: companyId,
    quote_id: v.quoteId,
    description: v.description,
    quantity: v.quantity,
    unit_price_cents: Math.round(v.price * 100),
    optional: formData.get("optional") === "on",
    tier: z.enum(["good", "better", "best"]).safeParse(formData.get("tier")).data ?? null,
    position: count ?? 0,
  });
  await refreshTotal(supabase, v.quoteId);
  revalidatePath(`/quotes/${v.quoteId}`);
}

export async function deleteQuoteItem(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z
    .object({ itemId: z.string().uuid(), quoteId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  await supabase.from("quote_items").delete().eq("id", parsed.data.itemId);
  await refreshTotal(supabase, parsed.data.quoteId);
  revalidatePath(`/quotes/${parsed.data.quoteId}`);
}

export async function sendQuote(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const id = z.string().uuid().safeParse(formData.get("quoteId"));
  if (!id.success) return;

  // A quote needs at least one line before the customer can see it.
  const { count } = await supabase
    .from("quote_items")
    .select("id", { count: "exact", head: true })
    .eq("quote_id", id.data);
  if (!count) return;

  await refreshTotal(supabase, id.data);
  await supabase
    .from("quotes")
    .update({ status: "sent", sent_at: new Date().toISOString(), customer_message: null })
    .eq("id", id.data)
    .in("status", ["draft", "changes_requested"]);
  revalidatePath(`/quotes/${id.data}`);
  revalidatePath("/quotes");
}

/** Approved quote -> job + draft invoice with exactly what the customer accepted. */
export async function convertQuoteToJob(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const id = z.string().uuid().safeParse(formData.get("quoteId"));
  if (!id.success) return;

  const { data: quote } = await supabase
    .from("quotes")
    .select("id, status, job_id, customer_id, location_id, title, intro, tax_bps, request_id, deposit_percent")
    .eq("id", id.data)
    .single();
  if (!quote || quote.status !== "approved") return;
  if (quote.job_id) redirect(`/jobs/${quote.job_id}`);
  if (!quote.location_id) return;

  const { data: job } = await supabase
    .from("jobs")
    .insert({
      company_id: companyId,
      customer_id: quote.customer_id,
      location_id: quote.location_id,
      title: quote.title,
      description: quote.intro,
    })
    .select("id")
    .single();
  if (!job) return;

  const { data: items } = await supabase
    .from("quote_items")
    .select("description, quantity, unit_price_cents, optional, selected, tier")
    .eq("quote_id", quote.id)
    .order("position");
  // Approval marked exactly the accepted lines (package and extras).
  const accepted = ((items ?? []) as Pick<QuoteItem, "description" | "quantity" | "unit_price_cents" | "selected">[]).filter(
    (i) => i.selected,
  );
  const subtotal = accepted.reduce((sum, i) => sum + i.quantity * i.unit_price_cents, 0);
  const tax = Math.round((subtotal * (quote.tax_bps as number)) / 10000);
  const totals = { subtotal, tax, total: subtotal + tax };

  const { data: invoice } = await supabase
    .from("invoices")
    .insert({
      company_id: companyId,
      job_id: job.id,
      customer_id: quote.customer_id,
      total_cents: totals.total,
      deposit_cents: depositCents(totals.total, quote.deposit_percent as number),
    })
    .select("id")
    .single();
  if (invoice) {
    const lines = accepted.map((i) => ({
      company_id: companyId,
      invoice_id: invoice.id,
      description: i.description,
      quantity: i.quantity,
      unit_price_cents: i.unit_price_cents,
    }));
    if (totals.tax > 0) {
      lines.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: `Tax (${(((quote.tax_bps as number) / 100)).toFixed(2)}%)`,
        quantity: 1,
        unit_price_cents: totals.tax,
      });
    }
    await supabase.from("invoice_items").insert(lines);
  }

  await supabase.from("quotes").update({ job_id: job.id }).eq("id", quote.id);
  if (quote.request_id) {
    await supabase
      .from("service_requests")
      .update({ status: "scheduled", job_id: job.id })
      .eq("id", quote.request_id);
  }
  revalidatePath("/quotes");
  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}
