import { Time } from "@/components/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPortalSession } from "@/lib/portal";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";
import { startPortalPayment } from "../../actions";
import { loadInvoiceDue } from "@/lib/checkout";

export default async function PortalInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; payment?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase } = await getPortalSession();

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, status, total_cents, created_at, paid_at")
    .eq("id", id)
    .neq("status", "draft")
    .maybeSingle();
  if (!invoice) notFound();

  const { data: items } = await supabase
    .from("invoice_items")
    .select("id, description, quantity, unit_price_cents")
    .eq("invoice_id", id);

  const money = (await loadInvoiceDue(supabase, id))!;
  const canPay =
    invoice.status === "sent" &&
    money.due > 0 &&
    Boolean(process.env.STRIPE_SECRET_KEY && process.env.INVOICE_PAID_SECRET);

  return (
    <>
      <Link href="/portal/invoices" className="text-sm text-neutral-600 underline">
        ← All invoices
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Invoice</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          <Time value={invoice.created_at as string} />
          {invoice.paid_at ? (<> · paid <Time value={invoice.paid_at as string} /></>) : ""}
        </p>
      </div>

      {query.paid && (
        <p role="status" className="rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-800">
          Payment received. Thank you!
        </p>
      )}
      {query.payment === "failed" && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-2 text-sm text-red-800">
          We could not confirm the payment. You were not charged twice; contact us if this persists.
        </p>
      )}

      <Card>
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-600 dark:text-neutral-400">
            <tr>
              <th className="pb-2 font-normal">Description</th>
              <th className="pb-2 text-right font-normal">Qty</th>
              <th className="pb-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((i) => (
              <tr key={i.id as string} className="border-t border-neutral-200 dark:border-neutral-800">
                <td className="py-2">{i.description as string}</td>
                <td className="py-2 text-right">{i.quantity as number}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatMoney((i.quantity as number) * (i.unit_price_cents as number))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-neutral-300 font-semibold dark:border-neutral-700">
              <td className="pt-3" colSpan={2}>
                Total
              </td>
              <td className="pt-3 text-right tabular-nums">{formatMoney(invoice.total_cents as number)}</td>
            </tr>
          </tfoot>
        </table>
      </Card>

      {money.paid > 0 && invoice.status === "sent" && (
        <p className="text-sm">
          Paid so far {formatMoney(money.paid)} · balance <strong>{formatMoney(money.balance)}</strong>
        </p>
      )}

      {canPay && (
        <form action={startPortalPayment}>
          <input type="hidden" name="invoiceId" value={invoice.id as string} />
          <button className="min-h-12 w-full rounded-xl bg-brand px-6 py-3 text-base font-semibold text-white hover:bg-brand-dark sm:w-auto">
            Pay {money.isDeposit ? "deposit " : ""}{formatMoney(money.due)} by card
          </button>
        </form>
      )}
    </>
  );
}
