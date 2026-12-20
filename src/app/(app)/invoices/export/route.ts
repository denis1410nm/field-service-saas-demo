import { NextResponse, type NextRequest } from "next/server";
import { getSession, isStaff } from "@/lib/session";
import { accountingCsv, type ExportFormat, type ExportInvoice } from "@/lib/accounting";

export async function GET(request: NextRequest) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return new NextResponse("Forbidden", { status: 403 });

  const requested = request.nextUrl.searchParams.get("format");
  const format: ExportFormat = requested === "quickbooks" || requested === "xero" ? requested : "plain";

  const { data } = await supabase
    .from("invoices")
    .select(
      "id, status, total_cents, created_at, due_date, paid_at, customers(name, email), invoice_items(description, quantity, unit_price_cents)",
    )
    .order("created_at", { ascending: false });

  return new NextResponse(accountingCsv(format, (data ?? []) as unknown as ExportInvoice[]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${format}.csv"`,
    },
  });
}
