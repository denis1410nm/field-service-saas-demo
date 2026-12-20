import { Time } from "@/components/time";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";
import { Avatar } from "@/components/avatar";

type InvoiceRow = {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
  customer_id: string;
  customers: { name: string } | null;
};

const STYLE: Record<string, string> = {
  draft: "bg-neutral-100 text-neutral-700",
  sent: "bg-blue-100 text-blue-800",
  paid: "bg-emerald-100 text-emerald-800",
  void: "bg-red-100 text-red-800",
};

export default async function InvoicesPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("invoices")
    .select("id, status, total_cents, created_at, customer_id, customers(name)")
    .order("created_at", { ascending: false });
  const invoices = (data ?? []) as unknown as InvoiceRow[];

  const unpaid = invoices
    .filter((i) => i.status === "sent")
    .reduce((s, i) => s + i.total_cents, 0);
  const paid = invoices
    .filter((i) => i.status === "paid")
    .reduce((s, i) => s + i.total_cents, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Invoices</h1>
        {/* File downloads from a route handler: plain links are correct here. */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-neutral-500">Export for</span>
          {[
            ["plain", "CSV"],
            ["quickbooks", "QuickBooks"],
            ["xero", "Xero"],
          ].map(([format, label]) => (
            <a
              key={format}
              href={`/invoices/export?format=${format}`}
              className="rounded-lg border border-neutral-300 px-3 py-1.5"
            >
              {label}
            </a>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Awaiting payment
          </p>
          <p className="text-2xl font-semibold">{formatMoney(unpaid)}</p>
        </Card>
        <Card>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Paid</p>
          <p className="text-2xl font-semibold">{formatMoney(paid)}</p>
        </Card>
      </div>

      <Card>
        {invoices.length === 0 ? (
          <p className="text-neutral-600 dark:text-neutral-400">
            No invoices yet. Create one from a job.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {invoices.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/invoices/${i.id}`}
                  className="flex items-center justify-between gap-4 py-3 hover:opacity-80"
                >
                  <div className="flex items-center gap-3">
                    <Avatar id={i.customer_id} name={i.customers?.name} />
                    <div>
                    <p className="font-medium">{i.customers?.name}</p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      <Time value={i.created_at} />
                    </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-medium">
                      {formatMoney(i.total_cents)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STYLE[i.status]}`}
                    >
                      {i.status}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
