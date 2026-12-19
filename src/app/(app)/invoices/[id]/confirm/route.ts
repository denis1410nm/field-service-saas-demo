import { NextResponse, type NextRequest } from "next/server";
import { getSession, isStaff } from "@/lib/session";
import { getStripe } from "@/lib/stripe";

// Stripe sends the user back here after Checkout. Never trust the redirect
// alone: ask Stripe for the session and check it matches this invoice.
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const back = (query = "") =>
    NextResponse.redirect(new URL(`/invoices/${id}${query}`, request.url));

  const { supabase, role } = await getSession();
  if (!isStaff(role)) return back();

  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (!sessionId) return back();

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, status, total_cents, stripe_session_id")
    .eq("id", id)
    .single();
  if (!invoice || invoice.stripe_session_id !== sessionId) return back();
  if (invoice.status === "paid") return back("?paid=1");

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  const valid =
    session.metadata?.invoice_id === invoice.id &&
    session.payment_status === "paid" &&
    session.amount_total === invoice.total_cents;
  if (!valid) return back("?payment=failed");

  await supabase
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", invoice.id)
    .eq("status", "sent");

  return back("?paid=1");
}
