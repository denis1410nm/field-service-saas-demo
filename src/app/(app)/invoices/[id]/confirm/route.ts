import { NextResponse, type NextRequest } from "next/server";
import { getSession, isStaff } from "@/lib/session";
import { confirmInvoiceCheckout } from "@/lib/checkout";

// Stripe sends the user back here after Checkout.
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { supabase, role } = await getSession();
  const back = (query = "") => NextResponse.redirect(new URL(`/invoices/${id}${query}`, request.url));
  if (!isStaff(role)) return back();
  const ok = await confirmInvoiceCheckout(supabase, id, request.nextUrl.searchParams.get("session_id"));
  return back(ok ? "?paid=1" : "?payment=failed");
}
