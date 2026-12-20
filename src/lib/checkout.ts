import type { SupabaseClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripe";
import { invoiceDue } from "@/lib/payments";

export async function loadInvoiceDue(supabase: SupabaseClient, invoiceId: string) {
  const [{ data: invoice }, { data: payments }] = await Promise.all([
    supabase.from("invoices").select("id, status, total_cents, deposit_cents").eq("id", invoiceId).single(),
    supabase.from("payments").select("amount_cents").eq("invoice_id", invoiceId),
  ]);
  if (!invoice) return null;
  const paid = (payments ?? []).reduce((s, p) => s + (p.amount_cents as number), 0);
  return {
    id: invoice.id as string,
    status: invoice.status as string,
    paid,
    ...invoiceDue(invoice.total_cents as number, invoice.deposit_cents as number, paid),
  };
}

/** Starts Stripe Checkout for what is due now. Amounts come from the database only. */
export async function createInvoiceCheckout(
  supabase: SupabaseClient,
  invoiceId: string,
  opts: { successUrl: string; cancelUrl: string; email?: string },
) {
  const invoice = await loadInvoiceDue(supabase, invoiceId);
  if (!invoice || invoice.status !== "sent" || invoice.due <= 0) return null;

  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    // Charge exactly the invoice currency and amount; no local-currency conversion.
    adaptive_pricing: { enabled: false },
    customer_email: opts.email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: invoice.due,
          product_data: {
            name: invoice.isDeposit ? "Deposit" : invoice.paid > 0 ? "Remaining balance" : "Invoice",
          },
        },
      },
    ],
    metadata: { invoice_id: invoice.id },
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
  });
  return session.url;
}

/**
 * Records a finished Checkout Session. The redirect back is never trusted:
 * Stripe is asked, and the database wants a server-only secret. Recording the
 * same session twice does nothing.
 */
export async function confirmInvoiceCheckout(
  supabase: SupabaseClient,
  invoiceId: string,
  sessionId: string | null,
) {
  const secret = process.env.INVOICE_PAID_SECRET;
  if (!sessionId || !secret) return false;
  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (
    session.metadata?.invoice_id !== invoiceId ||
    session.payment_status !== "paid" ||
    session.currency !== "usd" ||
    !session.amount_total
  ) {
    return false;
  }
  const { error } = await supabase.rpc("record_card_payment", {
    p_invoice: invoiceId,
    p_amount: session.amount_total,
    p_session: session.id,
    p_secret: secret,
  });
  return !error;
}
