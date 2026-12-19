import { NextResponse } from "next/server";
import { getSession, isStaff } from "@/lib/session";
import { csvCell } from "@/lib/csv";

const cell = csvCell;

export async function GET() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return new NextResponse("Forbidden", { status: 403 });

  const { data } = await supabase
    .from("invoices")
    .select("id, status, total_cents, created_at, paid_at, customers(name)")
    .order("created_at", { ascending: false });

  const rows = (data ?? []) as unknown as {
    id: string;
    status: string;
    total_cents: number;
    created_at: string;
    paid_at: string | null;
    customers: { name: string } | null;
  }[];

  const header = ["Invoice ID", "Customer", "Status", "Total (USD)", "Created", "Paid"];
  const lines = rows.map((r) =>
    [
      r.id,
      r.customers?.name ?? "",
      r.status,
      (r.total_cents / 100).toFixed(2),
      r.created_at,
      r.paid_at ?? "",
    ]
      .map(cell)
      .join(","),
  );

  return new NextResponse([header.map(cell).join(","), ...lines].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="invoices.csv"',
    },
  });
}
