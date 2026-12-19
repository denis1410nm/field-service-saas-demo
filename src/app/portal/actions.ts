"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getPortalSession } from "@/lib/portal";
import { appUrl, getStripe } from "@/lib/stripe";

export type PortalState = { error?: string; ok?: boolean };

const requestSchema = z.object({
  locationId: z.string().uuid().or(z.literal("")),
  serviceId: z.string().uuid().or(z.literal("")),
  description: z.string().trim().min(3, "Tell us what you need.").max(2000),
  preferredDate: z.string(),
  preferredWindow: z.enum(["any", "morning", "afternoon"]),
});

export async function createRequest(
  _prev: PortalState,
  formData: FormData,
): Promise<PortalState> {
  const { supabase, customer } = await getPortalSession();
  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  // Row level security checks this really is the customer's own record.
  const { error } = await supabase.from("service_requests").insert({
    company_id: customer.company_id,
    customer_id: customer.id,
    location_id: v.locationId || null,
    service_id: v.serviceId || null,
    description: v.description,
    preferred_date: v.preferredDate || null,
    preferred_window: v.preferredWindow,
  });
  if (error) return { error: "Could not send your request. Please try again." };

  revalidatePath("/portal/requests");
  return { ok: true };
}

export async function respondToQuote(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  const { supabase } = await getPortalSession();
  const parsed = z
    .object({
      quoteId: z.string().uuid(),
      action: z.enum(["approve", "changes", "decline"]),
      signature: z.string().max(120).default(""),
      message: z.string().max(2000).default(""),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid request." };
  const v = parsed.data;

  const selected = formData
    .getAll("selected")
    .filter((x): x is string => typeof x === "string" && z.string().uuid().safeParse(x).success);

  if (v.action === "approve" && v.signature.trim().length < 2) {
    return { error: "Type your full name to sign." };
  }
  if (v.action === "changes" && v.message.trim().length < 3) {
    return { error: "Tell us what you would like changed." };
  }

  const { error } = await supabase.rpc("respond_to_quote", {
    p_quote: v.quoteId,
    p_action: v.action,
    p_selected: selected,
    p_signature: v.signature,
    p_message: v.message,
  });
  if (error) return { error: "This quote can no longer be changed." };

  revalidatePath("/portal/quotes");
  revalidatePath(`/portal/quotes/${v.quoteId}`);
  return {};
}

export async function startPortalPayment(formData: FormData) {
  const { supabase, user } = await getPortalSession();
  const invoiceId = z.string().uuid().safeParse(formData.get("invoiceId"));
  if (!invoiceId.success) return;

  // RLS only returns the customer's own invoices.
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
    adaptive_pricing: { enabled: false },
    customer_email: user.email ?? undefined,
    line_items: (items ?? []).map((i) => ({
      quantity: i.quantity as number,
      price_data: {
        currency: "usd",
        unit_amount: i.unit_price_cents as number,
        product_data: { name: i.description as string },
      },
    })),
    metadata: { invoice_id: invoice.id },
    success_url: `${appUrl()}/portal/invoices/${invoice.id}/confirm?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/portal/invoices/${invoice.id}`,
  });

  if (session.url) redirect(session.url);
}
