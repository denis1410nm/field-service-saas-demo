import { NextResponse, type NextRequest } from "next/server";
import { getPortalSession } from "@/lib/portal";
import { getStripe } from "@/lib/stripe";

// Stripe returns the customer here after Checkout. Never trust the redirect
// alone: ask Stripe for the session and check it matches this invoice. The
// database then needs a server-only secret before it will mark anything paid.
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const back = (query = "") =>
    NextResponse.redirect(new URL(`/portal/invoices/${id}${query}`, request.url));

  const { supabase } = await getPortalSession();
  const sessionId = request.nextUrl.searchParams.get("session_id");
  const secret = process.env.INVOICE_PAID_SECRET;
  if (!sessionId || !secret) return back("?payment=failed");

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, status, total_cents")
    .eq("id", id)
    .single();
  if (!invoice) return back("?payment=failed");
  if (invoice.status === "paid") return back("?paid=1");

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  const valid =
    session.metadata?.invoice_id === invoice.id &&
    session.payment_status === "paid" &&
    session.currency === "usd" &&
    session.amount_total === invoice.total_cents;
  if (!valid) return back("?payment=failed");

  const { error } = await supabase.rpc("mark_invoice_paid", {
    p_invoice: invoice.id,
    p_secret: secret,
  });
  return back(error ? "?payment=failed" : "?paid=1");
}
