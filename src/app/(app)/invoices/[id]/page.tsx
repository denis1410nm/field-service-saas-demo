import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Card, inputClass, primaryButton } from "@/components/ui";
import { addInvoiceItem, setInvoiceStatus, startCardPayment } from "../actions";

type Invoice = {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
  paid_at: string | null;
  job_id: string | null;
  customers: { name: string; email: string | null } | null;
};
type Item = {
  id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; payment?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/dashboard");

  const { data } = await supabase
    .from("invoices")
    .select(
      "id, status, total_cents, created_at, paid_at, job_id, customers(name, email)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const invoice = data as unknown as Invoice;

  const { data: itemRows } = await supabase
    .from("invoice_items")
    .select("id, description, quantity, unit_price_cents")
    .eq("invoice_id", id);
  const items = (itemRows ?? []) as Item[];

  const isDraft = invoice.status === "draft";

  return (
    <>
      <div>
        <Link href="/invoices" className="text-sm text-neutral-600 underline">
          ← All invoices
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">
          Invoice for {invoice.customers?.name}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Created {formatDateTime(invoice.created_at)} ·{" "}
          <span className="capitalize">{invoice.status}</span>
          {invoice.paid_at ? ` · paid ${formatDateTime(invoice.paid_at)}` : ""}
        </p>
        {invoice.job_id && (
          <Link
            href={`/jobs/${invoice.job_id}`}
            className="text-sm underline"
          >
            View job
          </Link>
        )}
      </div>

      {query.paid && invoice.status === "paid" && (
        <p role="status" className="rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-800">
          Payment received. Thank you.
        </p>
      )}
      {query.payment === "failed" && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-2 text-sm text-red-800">
          Payment could not be verified. No money was recorded.
        </p>
      )}

      <Card>
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-600 dark:text-neutral-400">
            <tr>
              <th className="pb-2 font-normal">Description</th>
              <th className="pb-2 text-right font-normal">Qty</th>
              <th className="pb-2 text-right font-normal">Price</th>
              <th className="pb-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-t border-neutral-200 dark:border-neutral-800">
                <td className="py-2">{i.description}</td>
                <td className="py-2 text-right">{i.quantity}</td>
                <td className="py-2 text-right">
                  {formatMoney(i.unit_price_cents)}
                </td>
                <td className="py-2 text-right">
                  {formatMoney(i.quantity * i.unit_price_cents)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-neutral-300 font-semibold dark:border-neutral-700">
              <td className="pt-3" colSpan={3}>
                Total
              </td>
              <td className="pt-3 text-right">
                {formatMoney(invoice.total_cents)}
              </td>
            </tr>
          </tfoot>
        </table>
      </Card>

      {isDraft && (
        <Card>
          <h2 className="mb-3 font-medium">Add line item</h2>
          <form action={addInvoiceItem} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Description
              <input name="description" required className={inputClass} />
            </label>
            <label className="flex w-20 flex-col gap-1 text-sm">
              Qty
              <input
                name="quantity"
                type="number"
                min="1"
                defaultValue="1"
                className={inputClass}
              />
            </label>
            <label className="flex w-28 flex-col gap-1 text-sm">
              Price (USD)
              <input
                name="price"
                type="number"
                min="0"
                step="0.01"
                defaultValue="0"
                className={inputClass}
              />
            </label>
            <button className={primaryButton}>Add</button>
          </form>
        </Card>
      )}

      <div className="flex gap-3">
        {invoice.status === "draft" && (
          <StatusButton id={invoice.id} status="sent" label="Mark as sent" primary />
        )}
        {invoice.status === "sent" && invoice.total_cents > 0 && (
          <form action={startCardPayment}>
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <button className={primaryButton}>Pay by card</button>
          </form>
        )}
        {invoice.status === "sent" && (
          <StatusButton id={invoice.id} status="paid" label="Mark as paid (cash)" />
        )}
        {(invoice.status === "draft" || invoice.status === "sent") && (
          <StatusButton id={invoice.id} status="void" label="Void" />
        )}
      </div>
    </>
  );
}

function StatusButton({
  id,
  status,
  label,
  primary,
}: {
  id: string;
  status: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={setInvoiceStatus}>
      <input type="hidden" name="invoiceId" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        className={
          primary
            ? primaryButton
            : "rounded-lg border border-neutral-300 px-4 py-2 text-sm"
        }
      >
        {label}
      </button>
    </form>
  );
}
