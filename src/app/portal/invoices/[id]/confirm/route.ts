import { NextResponse, type NextRequest } from "next/server";
import { getPortalSession } from "@/lib/portal";
import { confirmInvoiceCheckout } from "@/lib/checkout";

// Stripe returns the customer here after Checkout.
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { supabase } = await getPortalSession();
  const ok = await confirmInvoiceCheckout(supabase, id, request.nextUrl.searchParams.get("session_id"));
  return NextResponse.redirect(new URL(`/portal/invoices/${id}${ok ? "?paid=1" : "?payment=failed"}`, request.url));
}
