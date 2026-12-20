"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { appUrl } from "@/lib/stripe";
import { createInvoiceCheckout } from "@/lib/checkout";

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

  const base = `${appUrl()}/invoices/${invoiceId.data}`;
  const url = await createInvoiceCheckout(supabase, invoiceId.data, {
    successUrl: `${base}/confirm?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: base,
  });
  if (url) redirect(url);
}

// Cash, cheque or bank transfer. The database refuses more than the balance.
export async function recordPayment(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z
    .object({
      invoiceId: z.string().uuid(),
      amount: z.coerce.number().positive().max(1_000_000),
      method: z.enum(["cash", "check", "bank"]),
      note: z.string().trim().max(200).default(""),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;
  await supabase.from("payments").insert({
    company_id: companyId,
    invoice_id: v.invoiceId,
    amount_cents: Math.round(v.amount * 100),
    method: v.method,
    note: v.note || null,
  });
  revalidatePath(`/invoices/${v.invoiceId}`);
  revalidatePath("/invoices");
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
      // Payment is due two weeks after sending.
      ...(status === "sent"
        ? { due_date: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10) }
        : {}),
    })
    .eq("id", invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
}
