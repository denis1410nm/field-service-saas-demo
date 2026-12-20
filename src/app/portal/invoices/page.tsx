import { Time } from "@/components/time";
import Link from "next/link";
import { getPortalSession } from "@/lib/portal";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";

type Row = { id: string; status: string; total_cents: number; created_at: string; paid_at: string | null };

const STYLE: Record<string, { label: string; style: string }> = {
  sent: { label: "Due", style: "bg-rose-100 text-rose-800" },
  paid: { label: "Paid", style: "bg-emerald-100 text-emerald-800" },
  void: { label: "Void", style: "bg-neutral-100 text-neutral-700" },
};

export default async function PortalInvoicesPage() {
  const { supabase } = await getPortalSession();
  const { data } = await supabase
    .from("invoices")
    .select("id, status, total_cents, created_at, paid_at")
    .neq("status", "draft")
    .order("created_at", { ascending: false });
  const invoices = (data ?? []) as Row[];
  const due = invoices.filter((i) => i.status === "sent").reduce((s, i) => s + i.total_cents, 0);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Invoices</h1>
        {due > 0 && (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            You owe <span className="font-semibold text-foreground">{formatMoney(due)}</span>
          </p>
        )}
      </div>
      <Card className="p-0">
        {invoices.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-600 dark:text-neutral-400">No invoices yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {invoices.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/portal/invoices/${i.id}`}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <p className="flex-1 text-sm text-neutral-600 dark:text-neutral-400">
                    <Time value={i.created_at} />
                  </p>
                  <span className="font-medium tabular-nums">{formatMoney(i.total_cents)}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STYLE[i.status].style}`}>
                    {STYLE[i.status].label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
