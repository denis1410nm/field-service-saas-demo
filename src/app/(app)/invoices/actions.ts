"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { appUrl, getStripe } from "@/lib/stripe";

type Supabase = Awaited<ReturnType<typeof getSession>>["supabase"];

async function recalcTotal(supabase: Supabase, invoiceId: string) {
  const { data } = await supabase
    .from("invoice_items")
    .select("quantity, unit_price_cents")
    .eq("invoice_id", invoiceId);
  const total = (data ?? []).reduce(
    (sum, i) => sum + (i.quantity as number) * (i.unit_price_cents as number),
    0,
  );
  await supabase
    .from("invoices")
    .update({ total_cents: total })
    .eq("id", invoiceId);
}

export async function createInvoiceFromJob(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const jobId = z.string().uuid().safeParse(formData.get("jobId"));
  if (!jobId.success) return;

  // One invoice per job: reuse the existing one.
  const { data: existing } = await supabase
    .from("invoices")
    .select("id")
    .eq("job_id", jobId.data)
    .maybeSingle();
  if (existing) redirect(`/invoices/${existing.id}`);

  const { data: job } = await supabase
    .from("jobs")
    .select("customer_id, title, services(name, default_price_cents)")
    .eq("id", jobId.data)
    .single();
  if (!job) return;

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({
      company_id: companyId,
      job_id: jobId.data,
      customer_id: job.customer_id,
    })
    .select("id")
    .single();
  if (error || !invoice) return;

  const service = Array.isArray(job.services) ? job.services[0] : job.services;
  await supabase.from("invoice_items").insert({
    company_id: companyId,
    invoice_id: invoice.id,
    description: service?.name ?? job.title,
    quantity: 1,
    unit_price_cents: service?.default_price_cents ?? 0,
  });
  await recalcTotal(supabase, invoice.id);

  redirect(`/invoices/${invoice.id}`);
}

const itemSchema = z.object({
  invoiceId: z.string().uuid(),
  description: z.string().trim().min(1).max(200),
  quantity: z.coerce.number().int().min(1).max(1000),
  price: z.coerce.number().min(0).max(1000000),
});

export async function addInvoiceItem(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = itemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;

  // Only draft invoices can be edited.
  const { data: invoice } = await supabase
    .from("invoices")
    .select("status")
    .eq("id", v.invoiceId)
    .single();
  if (invoice?.status !== "draft") return;

  await supabase.from("invoice_items").insert({
    company_id: companyId,
    invoice_id: v.invoiceId,
    description: v.description,
    quantity: v.quantity,
    unit_price_cents: Math.round(v.price * 100),
  });
  await recalcTotal(supabase, v.invoiceId);
  revalidatePath(`/invoices/${v.invoiceId}`);
  revalidatePath("/invoices");
}

export async function startCardPayment(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const invoiceId = z.string().uuid().safeParse(formData.get("invoiceId"));
  if (!invoiceId.success) return;

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, status, total_cents")
    .eq("id", invoiceId.data)
    .single();
  if (!invoice || invoice.status !== "sent" || invoice.total_cents <= 0) return;

  const { data: items } = await supabase
    .from("invoice_items")
    .select("description, quantity, unit_price_cents")
    .eq("invoice_id", invoice.id);

  // Prices come from the database, never from the browser.
  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    // Charge exactly the invoice currency and amount; no local-currency
    // conversion, otherwise amount_total would not match the invoice.
    adaptive_pricing: { enabled: false },
    line_items: (items ?? []).map((i) => ({
      quantity: i.quantity as number,
      price_data: {
        currency: "usd",
        unit_amount: i.unit_price_cents as number,
        product_data: { name: i.description as string },
      },
    })),
    metadata: { invoice_id: invoice.id },
    success_url: `${appUrl()}/invoices/${invoice.id}/confirm?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/invoices/${invoice.id}`,
  });

  await supabase
    .from("invoices")
    .update({ stripe_session_id: session.id })
    .eq("id", invoice.id);

  if (session.url) redirect(session.url);
}

const statusSchema = z.object({
  invoiceId: z.string().uuid(),
  status: z.enum(["sent", "paid", "void"]),
});

const ALLOWED: Record<string, string[]> = {
  draft: ["sent", "void"],
  sent: ["paid", "void"],
};

export async function setInvoiceStatus(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { invoiceId, status } = parsed.data;

  const { data: invoice } = await supabase
    .from("invoices")
    .select("status")
    .eq("id", invoiceId)
    .single();
  if (!invoice || !ALLOWED[invoice.status as string]?.includes(status)) return;

  await supabase
    .from("invoices")
    .update({
      status,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    })
    .eq("id", invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
}
