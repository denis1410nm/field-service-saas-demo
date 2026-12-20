import { Time } from "@/components/time";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { QUOTE_STATUS_LABEL, QUOTE_STATUS_STYLE } from "@/lib/quotes";
import { Avatar } from "@/components/avatar";
import { Card, primaryButton } from "@/components/ui";

type Row = {
  id: string;
  number: number;
  title: string;
  status: string;
  total_cents: number;
  created_at: string;
  customer_id: string;
  customers: { name: string } | null;
};

export default async function QuotesPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("quotes")
    .select("id, number, title, status, total_cents, created_at, customer_id, customers(name)")
    .order("created_at", { ascending: false });
  const quotes = (data ?? []) as unknown as Row[];

  const open = quotes
    .filter((q) => q.status === "sent")
    .reduce((s, q) => s + q.total_cents, 0);
  const won = quotes
    .filter((q) => q.status === "approved")
    .reduce((s, q) => s + q.total_cents, 0);

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Quotes</h1>
        <Link href="/quotes/new" className={primaryButton}>
          New quote
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Awaiting approval</p>
          <p className="text-2xl font-semibold">{formatMoney(open)}</p>
        </Card>
        <Card>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Approved</p>
          <p className="text-2xl font-semibold">{formatMoney(won)}</p>
        </Card>
      </div>

      <Card className="p-0">
        {quotes.length === 0 ? (
          <p className="p-6 text-center text-neutral-600 dark:text-neutral-400">
            No quotes yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {quotes.map((q) => (
              <li key={q.id}>
                <Link
                  href={`/quotes/${q.id}`}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <Avatar id={q.customer_id} name={q.customers?.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      #{q.number} · {q.title}
                    </p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      {q.customers?.name} · <Time value={q.created_at} />
                    </p>
                  </div>
                  <span className="font-medium tabular-nums">{formatMoney(q.total_cents)}</span>
                  <span
                    className={`hidden rounded-full px-2.5 py-1 text-xs font-medium sm:inline ${QUOTE_STATUS_STYLE[q.status]}`}
                  >
                    {QUOTE_STATUS_LABEL[q.status]}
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
