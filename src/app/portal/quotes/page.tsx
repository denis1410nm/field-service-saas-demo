import { Time } from "@/components/time";
import Link from "next/link";
import { getPortalSession } from "@/lib/portal";
import { formatMoney } from "@/lib/format";
import { QUOTE_STATUS_LABEL, QUOTE_STATUS_STYLE } from "@/lib/quotes";
import { Card } from "@/components/ui";

type Row = { id: string; number: number; title: string; status: string; total_cents: number; sent_at: string | null };

export default async function PortalQuotesPage() {
  const { supabase } = await getPortalSession();
  const { data } = await supabase
    .from("quotes")
    .select("id, number, title, status, total_cents, sent_at")
    .order("sent_at", { ascending: false });
  const quotes = (data ?? []) as Row[];

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Quotes</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">Review, approve and sign.</p>
      </div>
      <Card className="p-0">
        {quotes.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-600 dark:text-neutral-400">No quotes yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {quotes.map((q) => (
              <li key={q.id}>
                <Link
                  href={`/portal/quotes/${q.id}`}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      #{q.number} · {q.title}
                    </p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      {q.sent_at ? <Time value={q.sent_at} /> : ""}
                    </p>
                  </div>
                  <span className="font-medium tabular-nums">{formatMoney(q.total_cents)}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${QUOTE_STATUS_STYLE[q.status]}`}>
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
